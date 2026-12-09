# Thu thap thong ke Nova Browser bang ELK

Nova Browser gui JSON toi da 1 lan/ngay/may. Logstash nhan dung JSON do,
khong can adapter nao.

## Chay

```bash
cd tools/elk
docker compose up -d
```

| | |
|---|---|
| Logstash (noi nhan) | `http://<may-chu>:9600` |
| Kibana (xem so lieu) | `http://<may-chu>:5601` |
| Elasticsearch | `http://<may-chu>:9200` |

Index sinh ra: `nova-browser-YYYY.MM.dd`

## Tro URL vao Nova

Hai cach, khong sua code:

**1. Bien moi truong (giong nhat)**
```bash
$env:NOVA_TELEMETRY_URL = "http://192.168.1.10:9600"
```

**2. File `kiosk.json`** — dung chung cho ca may quay:
```json
{ "telemetryUrl": "http://192.168.1.10:9600" }
```

App doc theo thu tu: `NOVA_TELEMETRY_URL` → `kiosk.json` → khong gui.

**Nhan tiep: telemetry van phai BAT trong menu.** Mac dinh la tat;
`url` chi quyet dinh gui di dau, khong tu bat.

## Cau hinh bao mat

Neu chay ELK tren may chua co gi: dung `http` va chi mo cong tren mang noi bo.
Neu can HTTPS, them `ssl => enabled` va `ssl_certificate` trong `logstash.conf`.

## Payload nhin nhu the nao

```json
{
  "id": "3f2a... (ma ngau nhien 16 byte)",
  "app": "nova-browser",
  "version": "1.0.0",
  "os": "win32",
  "arch": "x64",
  "electron": "44.7.0",
  "chrome": "140.0.0.0",
  "day": "2026-10-11",
  "counters": { "app.start": 1, "reader.toggle": 2 }
}
```

Khong co ten, email, IP, duong dan trang, tu khoa tim kiem, bookmark hay lich su.
Ham `count()` tu choi khoa khai bao chua thong tin ca nhan, co test lo.

## Query mau trong Kibana

```
# may dang bao cao trong 7 ngay qua
GET nova-browser-*/_search
{ "query": { "range": { "@timestamp": { "gte": "now-7d" } } },
  "size": 0,
  "aggs": { "the_may": { "cardinality": { "field": "id.keyword" } } } }
```

```
# tinh nang duoc dung nhieu nhat
GET nova-browser-*/_search
{ "size": 0,
  "aggs": { "the_tinh_nang": {
      "terms": { "field": "event.counters.app.start.keyword" } } } }
```