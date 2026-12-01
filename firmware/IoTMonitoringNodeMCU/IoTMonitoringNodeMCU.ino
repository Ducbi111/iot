/* ESP8266: publish DHT11/LDR and control three LEDs plus one fan via MQTT. */
#include <ESP8266WiFi.h>
#include <PubSubClient.h>
#include <DHT.h>

#define DHTPIN D1
#define DHTTYPE DHT11
#define LDR_PIN A0
#define LIGHT_1_LED D5
#define LIGHT_2_LED D7
#define LIGHT_3_LED D8
#define FAN_LED D6

DHT dht(DHTPIN, DHTTYPE);
const char* ssid = "toan";
const char* password = "11111112";
const char* mqtt_server = "172.20.10.14";
const int mqtt_port = 11226;
const char* mqtt_user = "toan";
const char* mqtt_password = "toan";

const char* TOPIC_SENSOR = "iot/node01/sensors";
const char* TOPIC_FAN_ACTION = "iot/node01/fan/action";
const char* TOPIC_FAN_STATUS = "iot/node01/fan/status";
const uint8_t lightPins[] = { LIGHT_1_LED, LIGHT_2_LED, LIGHT_3_LED };
const char* lightActionTopics[] = { "iot/node01/light1/action", "iot/node01/light2/action", "iot/node01/light3/action" };
const char* lightStatusTopics[] = { "iot/node01/light1/status", "iot/node01/light2/status", "iot/node01/light3/status" };

WiFiClient espClient;
PubSubClient client(espClient);
unsigned long lastSensorTime = 0;
const unsigned long SENSOR_INTERVAL = 5000;

void publishStatus(const char* topic, const char* status) { client.publish(topic, status); }

void handleLightAction(uint8_t index, const String& action) {
  if (action == "ON" || action == "OFF") {
    digitalWrite(lightPins[index], action == "ON" ? HIGH : LOW);
    publishStatus(lightStatusTopics[index], "SUCCESS");
  } else publishStatus(lightStatusTopics[index], "FAILED");
}

void handleFanAction(const String& action) {
  if (action == "ON" || action == "OFF") {
    digitalWrite(FAN_LED, action == "ON" ? HIGH : LOW);
    publishStatus(TOPIC_FAN_STATUS, "SUCCESS");
  } else publishStatus(TOPIC_FAN_STATUS, "FAILED");
}

void setupWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) delay(500);
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String message;
  for (unsigned int i = 0; i < length; i++) message += (char)payload[i];
  message.trim();
  const String topicString(topic);
  for (uint8_t i = 0; i < 3; i++) {
    if (topicString == lightActionTopics[i]) { handleLightAction(i, message); return; }
  }
  if (topicString == TOPIC_FAN_ACTION) handleFanAction(message);
}

void reconnectMQTT() {
  while (!client.connected()) {
    const String clientId = "ESP8266-" + String(ESP.getChipId(), HEX);
    if (client.connect(clientId.c_str(), mqtt_user, mqtt_password)) {
      for (uint8_t i = 0; i < 3; i++) client.subscribe(lightActionTopics[i], 1);
      client.subscribe(TOPIC_FAN_ACTION, 1);
    } else delay(5000);
  }
}

void publishSensorData() {
  const float temperature = dht.readTemperature();
  const float humidity = dht.readHumidity();
  const int light = analogRead(LDR_PIN);
  if (isnan(temperature) || isnan(humidity)) return;
  const String payload = "{\"temperature\":" + String(temperature, 1)
    + ",\"humidity\":" + String(humidity, 1)
    + ",\"light\":" + String(light) + "}";
  client.publish(TOPIC_SENSOR, payload.c_str());
}

void setup() {
  Serial.begin(115200);
  dht.begin();
  for (uint8_t i = 0; i < 3; i++) { pinMode(lightPins[i], OUTPUT); digitalWrite(lightPins[i], LOW); }
  pinMode(FAN_LED, OUTPUT);
  digitalWrite(FAN_LED, LOW);
  setupWiFi();
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(mqttCallback);
  client.setBufferSize(256);
}

void loop() {
  if (!client.connected()) reconnectMQTT();
  client.loop();
  const unsigned long now = millis();
  if (now - lastSensorTime >= SENSOR_INTERVAL) { lastSensorTime = now; publishSensorData(); }
}
