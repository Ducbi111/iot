# Firmware ESP8266 cho IoT Monitoring

Mở `IoTMonitoringNodeMCU/IoTMonitoringNodeMCU.ino` bằng Arduino IDE. Firmware đọc DHT11, LDR và điều khiển 3 đèn (D5, D7, D8) cùng 1 quạt (D6) qua MQTT.

| Thiết bị | NodeMCU | ESP8266 GPIO |
| --- | --- | --- |
| Đèn 1 | D5 | GPIO14 |
| Đèn 2 | D7 | GPIO13 |
| Đèn 3 | D8 | GPIO15 |
| Quạt | D6 | GPIO12 |

Đấu mỗi đèn/quạt: `GPIO -> điện trở 220–330Ω -> chân điều khiển relay/transistor`. Đặc biệt không đấu D8 theo kiểu active-low, vì GPIO15 phải LOW khi ESP8266 khởi động.

Trước khi nạp, thay Wi-Fi và cấu hình MQTT ở đầu file. Cài thư viện **PubSubClient** và **DHT sensor library**, chọn board **NodeMCU 1.0 (ESP-12E Module)** và đúng cổng COM.

## MQTT topics

- Publish cảm biến: `iot/node01/sensors` với payload `{ "temperature": .., "humidity": .., "light": .. }` mỗi 5 giây.
- Nhận lệnh đèn: `iot/node01/light{1|2|3}/action` (`ON` / `OFF`).
- Publish trạng thái đèn: `iot/node01/light{1|2|3}/status` (`SUCCESS` / `FAILED`).
- Nhận lệnh quạt: `iot/node01/fan/action`, trả trạng thái `iot/node01/fan/status`.

Dữ liệu cảm biến random do backend tự sinh, không cần firmware.
