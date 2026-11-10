#!/bin/sh
# Every night at 03:00 Tashkent: database and uploaded files into /backups.
# Daily copies stay 30 days, those of the 1st of a month stay 12 months.
# Copying /backups to a second place is still to be set up (docs/TZ.md 2.3).
set -eu

run() {
  stamp=$(TZ=Asia/Tashkent date +%Y-%m-%d)
  pg_dump -h postgres -U safokids -Fc safokids > "/backups/db-$stamp.dump.tmp"
  mv "/backups/db-$stamp.dump.tmp" "/backups/db-$stamp.dump"
  tar -czf "/backups/files-$stamp.tar.gz" -C /srv uploads
  find /backups -type f -mtime +30 ! -name '*-01.*' -delete
  find /backups -type f -mtime +365 -delete
  echo "backup done $stamp"
}

while true; do
  now=$(TZ=Asia/Tashkent date +%H%M)
  if [ "$now" = "0300" ]; then
    run
    sleep 60
  fi
  sleep 30
done
