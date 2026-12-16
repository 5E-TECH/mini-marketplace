# Zaxira vositalari (deploy/backup.sh, deploy/restore.sh): age — shifrlash, rclone — boshqa joyga nusxa
# (S3-mos xotira, SFTP, …), GNU tar — MinIO hajmi. Serverga hech narsa oʻrnatilmaydi, hammasi shu konteynerda.
FROM alpine:3.22

RUN apk add --no-cache age rclone tar bash coreutils findutils ca-certificates tzdata

ENV TZ=Asia/Tashkent
WORKDIR /backups
