#!/bin/sh
echo IyEvYmluL3NoCmNkIC9hcHAKZXhlYyBub2RlIGluZGV4LmpzCg== | base64 -d > /tmp/boot.sh
chmod +x /tmp/boot.sh
exec /bin/sh /tmp/boot.sh
