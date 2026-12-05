#!/bin/sh
set -eu
/app/tanaka migrate --force
exec /app/tanaka
