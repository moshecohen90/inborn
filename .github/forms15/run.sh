set -u
T=/data/local/tmp/inborn-forms
adb shell getprop ro.build.version.sdk
adb shell "rm -rf $T; mkdir -p $T/in $T/out"
adb push .github/forms15/reader.jar $T/
adb push .github/forms15/fw9.pdf .github/forms15/f2848.pdf $T/in/
adb shell "cd $T && DRAW=both CLASSPATH=$T/reader.jar app_process / com.inbornapp.docextract.Main out in/fw9.pdf in/f2848.pdf"
adb shell ls -l $T/out
mkdir -p out; adb pull $T/out/. out
