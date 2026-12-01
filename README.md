# IoT Monitoring - integrated project

This project connects the existing React UI to a Node.js/Express backend, SQLite, Mosquitto MQTT, and Socket.IO. The ESP8266 topic names are kept compatible with the supplied firmware.

## Prerequisites

- Node.js 20 LTS or newer (Node.js 22 LTS is suitable)
- Mosquitto running on the same PC as the backend, or reachable over the network
- ESP8266 firmware using the same MQTT listener port and credentials

## Project structure

- `frontend/`: React + Vite UI
- `backend/`: Express REST API, SQLite persistence, MQTT client, Socket.IO server
- `postman/IoT-Monitoring.postman_collection.json`: sample API requests
- `docs/database-schema.md`: database design

## Step 1 - Start Mosquitto

Start the Mosquitto broker with your actual configuration. The broker must listen on the same port configured in ESP8266 and backend. This starter uses port `11226` as the example.

If Mosquitto runs on the same Windows PC as Node.js, the backend can use `MQTT_HOST=127.0.0.1`. ESP8266 must use the laptop's current Wi-Fi IPv4 address.

## Step 2 - Configure and run backend

Open PowerShell in `backend/`:

```powershell
Copy-Item .env.example .env
notepad .env
npm install
npm start
```

Edit `.env` so `MQTT_PORT`, `MQTT_USERNAME`, and `MQTT_PASSWORD` match the Mosquitto configuration and ESP8266 firmware. Keep real credentials private. The API listens at `http://localhost:3000`.

Check `GET http://localhost:3000/api/health`. The response should include `"ok": true` and `"mqttConnected": true`.

Set `JWT_SECRET` to a long random value in `.env`. On the first run, the seeded account is `student`; its password is taken from `DEFAULT_USER_PASSWORD` (the example value is `123456`). Passwords are stored only as bcrypt hashes.

SQLite is created automatically at `backend/data/iot-monitoring.sqlite` on first start. The backend creates tables and seeds the node, sensors, devices, and profile.

## Step 3 - Test REST API in Postman

Import `postman/IoT-Monitoring.postman_collection.json` into Postman. Run `Login` first; its test script saves the JWT for the remaining requests. Device control requires MQTT connected and the ESP8266 online so the backend can receive the status response.

## Step 4 - Run frontend

Open a second PowerShell in `frontend/`:

```powershell
npm install
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`. Vite proxies `/api` and `/socket.io` to the backend.

## MQTT topics

- `iot/node01/sensors`: ESP8266 publishes `{ "temperature": 29.8, "humidity": 44, "light": 184 }`
- `iot/node01/hardware-monitoring`: hardware publishes `{ "sensor1": 6, "sensor2": 51, "sensor3": 501 }`; all values are persisted in `hardware_monitoring_data`
- `iot/node01/alert-led/1/action`, `iot/node01/alert-led/2/action`, `iot/node01/alert-led/3/action`: backend publishes retained `BLINK` or `OFF` for each warning LED
- `iot/node01/light/action`, `iot/node01/fan/action`: backend publishes `ON` or `OFF`
- `iot/node01/all/action`: backend publishes `ON` or `OFF` to control both
- `iot/node01/light/status`, `iot/node01/fan/status`, `iot/node01/all/status`: ESP8266 replies `SUCCESS` or `FAILED`

After a command is confirmed, the backend stores the latest light/fan state as a retained MQTT message. When the ESP8266 loses power and reconnects, Mosquitto replays that state on the subscribed action topic so the GPIO state is restored. Set `RESTORE_DEVICE_STATE=false` in `backend/.env` to disable this behavior.

The light sensor value is the raw ADC reading from `analogRead(A0)`; it is displayed as `ADC`, not lux, unless you calibrate the sensor.

## Hardware Monitoring tab

The **Hardware Monitoring** tab displays three custom sensor values with ranges `0-11`, `0-101`, and `0-1001`. When a value is greater than 50% of its range, its warning LED and screen card blink. The ESP8266 demo firmware creates a random reading every 5 seconds. The backend accepts only real hardware data by default; set `HARDWARE_SIMULATOR_INTERVAL_MS=5000` in `backend/.env` only when demonstrating without a board.

## Database model

`sensors` describes physical sensors; `sensor_data` stores one metric per row. The DHT11 is one physical sensor producing temperature and humidity metrics; the LDR produces light measurements. Device control requests create `PENDING` history rows and update them after an ESP8266 status response.

## Security

Do not commit `.env`, passwords, Wi-Fi credentials, or real broker credentials. MQTT username/password does not encrypt traffic; for internet-facing deployments, use TLS.
