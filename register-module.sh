#!/bin/sh
set -e

IAM_URL="${GATEHOUSE_IAM_URL:-http://localhost:9091}"
ADMIN_EMAIL="${GATEHOUSE_ADMIN_EMAIL:-admin@gatehouse.local}"
ADMIN_PASSWORD="${GATEHOUSE_ADMIN_PASSWORD:-Admin@12345}"
MANIFEST="$(dirname "$0")/gatehouse-module.json"

python3 - "$IAM_URL" "$ADMIN_EMAIL" "$ADMIN_PASSWORD" "$MANIFEST" << 'EOF'
import json, sys, urllib.request

iam_url, email, password, manifest_path = sys.argv[1:5]
with open(manifest_path, "r", encoding="utf-8") as f:
    config = json.load(f)

login_req = urllib.request.Request(
    f"{iam_url}/auth/login",
    data=json.dumps({"email": email, "password": password}).encode("utf-8"),
    headers={"Content-Type": "application/json"},
    method="POST",
)
token = json.loads(urllib.request.urlopen(login_req, timeout=5).read())["accessToken"]

gql_req = urllib.request.Request(
    f"{iam_url}/graphql",
    data=json.dumps({
        "query": "mutation($input: ImportModuleConfigInput!) { importModuleConfig(input: $input) { id key name upstream } }",
        "variables": {"input": config},
    }).encode("utf-8"),
    headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
    method="POST",
)
res = json.loads(urllib.request.urlopen(gql_req, timeout=5).read())
if "errors" in res:
    print("Registration failed:", res["errors"], file=sys.stderr)
    sys.exit(1)

mod = res["data"]["importModuleConfig"]
print(f"Registered module '{mod['name']}' (key={mod['key']}, upstream={mod['upstream']}) into Gatehouse IAM ({iam_url})")
EOF
