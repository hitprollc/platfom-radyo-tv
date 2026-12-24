#!/usr/bin/env bash
# Konstwi app Android la ak zouti SDK Android yo dirèkteman, san Gradle. Rezilta: app/android/out/admin.apk
#   ANDROID_HOME  dosye SDK a (platforms;android-35 ak build-tools)
#   KS, KS_PASS   kle siyati a. San yo, app la siyen ak yon kle pwovizwa: li bon pou tès sèlman.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
J="$ANDROID_HOME/platforms/android-35/android.jar"; T=$(ls -d "$ANDROID_HOME"/build-tools/3[5-9]* | sort -V | tail -1)
V=$(node -p "require('../../package.json').version"); IFS=. read -r a b c <<<"$V"
rm -rf out; mkdir -p out/assets out/gen out/cls out/dex
node ../bati.mjs out/assets/www
"$T/aapt2" compile --dir res -o out/res.zip
"$T/aapt2" link -I "$J" --manifest AndroidManifest.xml -A out/assets --java out/gen --min-sdk-version 26 --target-sdk-version 35 --version-code $((a * 10000 + b * 100 + c)) --version-name "$V" -o out/baz.apk out/res.zip
find src out/gen -name '*.java' > out/lis; javac -encoding UTF-8 -source 17 -target 17 -Xlint:-options -cp "$J" -d out/cls @out/lis
find out/cls -name '*.class' > out/cls.lis; "$T/d8" --release --min-api 26 --lib "$J" --output out/dex @out/cls.lis
(cd out/dex && zip -q ../baz.apk classes.dex)
"$T/zipalign" -f 4 out/baz.apk out/admin.apk
if [ -z "${KS:-}" ]; then KS=out/tes.jks; KS_PASS=pwovizwa; keytool -genkeypair -keystore "$KS" -storepass "$KS_PASS" -alias app -keyalg EC -groupname secp256r1 -validity 10000 -dname CN=tes 2>/dev/null; fi
KS_PASS="$KS_PASS" "$T/apksigner" sign --ks "$KS" --ks-pass env:KS_PASS out/admin.apk
"$T/apksigner" verify --print-certs out/admin.apk; ls -l out/admin.apk
