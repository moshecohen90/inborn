# What the app's main thread, its own tree of views and the screen each show, every few seconds.
while :; do
  pid=$(xcrun simctl spawn "$DEVICE" launchctl list | awk '/UIKitApplication:com.inbornapp/{print $1}')
  t=$(date -u +%H-%M-%S)
  case "$pid" in ''|-) echo "$t no app"; sleep 2; continue;; esac
  xcrun simctl io "$DEVICE" screenshot --type=bmp /tmp/w.bmp >/dev/null 2>&1; screen=$(md5 -q /tmp/w.bmp)
  sample "$pid" 1 10 -mayDie -file "watch/$t.txt" >/dev/null 2>&1
  tree=$(idb ui describe-all --udid "$DEVICE" 2>/dev/null | python3 -c 'import json,sys
try:
  a=json.load(sys.stdin); print(len(a), "|".join(str(n.get("AXUniqueId") or "") for n in a if n.get("AXUniqueId"))[:160])
except Exception as e: print("-", type(e).__name__)')
  echo "$(date -u +%H:%M:%S) from $t screen=$screen load=$(sysctl -n vm.loadavg) tree=$tree top=$(ps -Aro pcpu,comm | sed -n 2,5p | awk '{n=split($2,a,"/"); printf "%s:%s ", $1, a[n]}')"
done
