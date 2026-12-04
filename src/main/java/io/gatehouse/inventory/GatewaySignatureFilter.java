package io.gatehouse.inventory;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class GatewaySignatureFilter extends OncePerRequestFilter {

    private final ObjectMapper objectMapper;

    @Value("${gatehouse.downstream.signing-secret}")
    private String signingSecret;

    @Value("${gatehouse.downstream.signature-tolerance-seconds:30}")
    private long toleranceSeconds;

    public GatewaySignatureFilter(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        // Only protect /inventory/** data endpoints; allow static Login/Dashboard UI assets (/ and /ui-config)
        return !path.equals("/inventory") && !path.startsWith("/inventory/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String origin = req.getHeader("Origin");
        res.setHeader("Access-Control-Allow-Origin", (origin == null || origin.isBlank()) ? "*" : origin);
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, x-user-id, x-gateway-signature, x-gateway-timestamp");
        if ("OPTIONS".equalsIgnoreCase(req.getMethod())) {
            res.setStatus(HttpServletResponse.SC_NO_CONTENT);
            return;
        }

        String timestampStr = req.getHeader("x-gateway-timestamp");
        String signature = req.getHeader("x-gateway-signature");
        String userId = req.getHeader("x-user-id");
        String rolesCsv = req.getHeader("x-user-roles");

        if (timestampStr == null || signature == null || userId == null) {
            reject(res, "Direct access denied: Inventory API accepts requests only through Gatehouse API Gateway (:9090)");
            return;
        }

        long ts;
        try {
            ts = Long.parseLong(timestampStr.trim());
        } catch (NumberFormatException e) {
            reject(res, "Invalid x-gateway-timestamp header");
            return;
        }

        long drift = Math.abs(Instant.now().getEpochSecond() - ts);
        if (drift > toleranceSeconds) {
            reject(res, "Expired gateway signature (drift " + drift + "s > " + toleranceSeconds + "s)");
            return;
        }

        String canonicalPayload = timestampStr.trim() + "\n"
                + req.getMethod().toUpperCase(Locale.ROOT) + "\n"
                + req.getRequestURI() + "\n"
                + userId + "\n"
                + (rolesCsv == null ? "" : rolesCsv);
        String expected = hmacSha256Hex(signingSecret, canonicalPayload);

        boolean valid = MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                signature.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8)
        );
        if (!valid) {
            reject(res, "Invalid gateway HMAC signature");
            return;
        }

        chain.doFilter(req, res);
    }

    private void reject(HttpServletResponse res, String message) throws IOException {
        res.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        res.setContentType("application/json");
        res.setCharacterEncoding("UTF-8");
        res.getWriter().write(objectMapper.writeValueAsString(Map.of(
                "error", "Untrusted Downstream Request",
                "message", message,
                "status", 401
        )));
    }

    private static String hmacSha256Hex(String secret, String message) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] sig = mac.doFinal(message.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(sig.length * 2);
            for (byte b : sig) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
