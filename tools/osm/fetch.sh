#!/bin/bash
# ดาวน์โหลดข้อมูล OpenStreetMap ของกรุงเทพฯ (ทีละช่อง 0.02°) จาก Overpass API
# ใช้: tools/osm/fetch.sh <โฟลเดอร์เก็บไฟล์>
OUT=${1:-osm_raw}; mkdir -p "$OUT"
API=${API:-https://maps.mail.ru/osm/tools/overpass/api/interpreter}
S=13.692; N=13.812; W=100.480; E=100.610; STEP=0.02
LATS=$(seq $S $STEP $N); [ -n "$REVERSE" ] && LATS=$(echo "$LATS" | tac)
for lat in $LATS; do for lon in $(seq $W $STEP $E); do
  s=$lat; n=$(echo "$lat+$STEP" | bc); w=$lon; e=$(echo "$lon+$STEP" | bc)
  f="$OUT/t_${s}_${w}.json"
  [ -s "$f" ] && continue
  BB="($s,$w,$n,$e)"
  Q="[out:json][timeout:300][maxsize:536870912];(
way[building]$BB;relation[building]$BB;
way[highway]$BB;way[railway]$BB;way[public_transport=platform]$BB;
way[natural]$BB;relation[natural=water]$BB;way[waterway]$BB;relation[waterway]$BB;
way[landuse]$BB;way[leisure]$BB;way[amenity]$BB;way[man_made]$BB;way[barrier]$BB;
node[highway]$BB;node[railway]$BB;node[shop]$BB;node[amenity]$BB;node[tourism]$BB;node[office][name]$BB;node[leisure][name]$BB;node[historic]$BB;
);out geom qt;"
  for try in 1 2 3 4 5; do
    curl -s -m 600 "$API" --data-urlencode "data=$Q" -o "$f.tmp.$$"
    if head -c 40 "$f.tmp.$$" | grep -q '"version"' && ! tail -c 400 "$f.tmp.$$" | grep -q '"remark"'; then mv "$f.tmp.$$" "$f"; echo "ok $f $(stat -c %s $f)"; break; fi
    echo "retry $f ($try)"; sleep $((try*10))
  done
  sleep 2
done; done
echo ALLDONE
