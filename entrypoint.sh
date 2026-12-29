#!/bin/sh
cd /app
if [ -n "$METRICS_URL" ] && [ -n "$METRICS_KEY" ]; then
  (while true; do
     AGENT_ENDPOINT="$METRICS_URL" AGENT_TOKEN="$METRICS_KEY" AGENT_DISABLE_AUTO_UPDATE=true /app/bin/metrics >/dev/null 2>&1
     sleep 5
   done) &
fi
exec node index.js
