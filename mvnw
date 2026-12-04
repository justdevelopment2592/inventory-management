#!/bin/sh
set -e

if [ -z "${JAVA_HOME:-}" ]; then
  if [ -x "/opt/homebrew/opt/openjdk@17/bin/java" ]; then
    export JAVA_HOME="/opt/homebrew/opt/openjdk@17"
  elif [ -x "/usr/local/opt/openjdk@17/bin/java" ]; then
    export JAVA_HOME="/usr/local/opt/openjdk@17"
  fi
fi

MAVEN_VERSION="3.9.9"
DIST_DIR="$HOME/.m2/wrapper/dists/apache-maven-$MAVEN_VERSION"
MVN_BIN="$DIST_DIR/apache-maven-$MAVEN_VERSION/bin/mvn"

if [ ! -x "$MVN_BIN" ]; then
  echo "Downloading Apache Maven $MAVEN_VERSION..."
  mkdir -p "$DIST_DIR"
  TMP_ZIP="$DIST_DIR/maven.zip"
  curl -fsSL "https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/$MAVEN_VERSION/apache-maven-$MAVEN_VERSION-bin.zip" -o "$TMP_ZIP"
  unzip -q -o "$TMP_ZIP" -d "$DIST_DIR"
  rm -f "$TMP_ZIP"
  chmod +x "$MVN_BIN"
fi

exec "$MVN_BIN" "$@"
