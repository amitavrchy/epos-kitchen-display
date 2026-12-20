# epos-kitchen-display

Kitchen display screen (KDS) for hospitality orders. React + TypeScript + Vite.

- Receives new orders and order changes in real time from the device bridge (epos-device-integration) over WebSocket, filtered by station (`?station=bar` or `VITE_KDS_STATION`).
- Per-order timers with warning / late colours.
- Start, Ready, Bump and Recall actions; tap an item to mark it done.
- Shows completed orders for recall.

## Epos repositories

This project is split into separate repositories (no monorepo). They talk to each other over HTTP/WebSocket APIs only.

| Repository | Purpose | Default port |
| --- | --- | --- |
| epos-pos-frontend | Cashier till app for touch terminals, plus customer-facing screen at /customer-display | 5173 |
| epos-backoffice-frontend | Back office web app: products, inventory, staff, reports, devices, settings | 5174 |
| epos-backend | Main API (NestJS + PostgreSQL) | 4000 |
| epos-kitchen-display | Kitchen display screen for hospitality orders | 5175 |
| epos-online-ordering | Customer-facing online ordering for collection and delivery (Next.js) | 3000 |
| epos-device-integration | Local device bridge on the till machine: scanners, printers, cash drawer, scales, displays, kitchen routing, payment terminals | 4100 |

## Run

```bash
npm install
cp .env.example .env
npm run dev            # http://localhost:5175
npm run build
npm run lint
```

## Environment

| Variable | Default | Description |
| --- | --- | --- |
| VITE_API_URL | http://localhost:4000/api | epos-backend base URL |
| VITE_DEVICE_SERVICE_URL | http://localhost:4100 | device bridge HTTP URL |
| VITE_DEVICE_WS_URL | ws://localhost:4100/ws | device bridge WebSocket URL |
| VITE_KDS_STATION | kitchen | station filter |
