# MileMarket Dedicated Bulk SMS Proxy Backend & Static Outbound IPv4 Architecture

## 1. Architectural Overview & Why This is Necessary

### The Core Problem with Serverless (Vercel) & Bulk SMS Gateways
- **Vercel Architecture**: Vercel executes frontend applications and serverless edge functions on dynamic, ephemeral cloud infrastructure (AWS Lambda, Cloudflare Anycast, Google Cloud).
- **Outbound IP Instability**: When Vercel makes an outbound HTTP request, that request exits through thousands of unpredictable dynamic IP addresses across global AWS/Cloudflare subnets. **Vercel cannot and does not guarantee a static outbound IPv4 address**.
- **Telco / Gateway Enforcement**: Tanzanian and East African telecom gateways (including **Beem Africa**, **NextSMS**, **SmartSMS**, and direct mobile network operators like Vodacom, Airtel, and Tigo) mandate **strict IP whitelisting** for API security and spam compliance. Any request arriving from an unwhitelisted dynamic IP receives `403 Forbidden` (`IP not whitelisted`).

### The Solution: Dedicated Static Outbound IPv4 SMS Proxy
```
┌────────────────────────────────────────────────────────┐
│               Vercel Frontend (SPA)                    │
│   - Hosts UI, POS, Inventory, Reports, Dashboard       │
│   - NO provider secrets, NO API keys in frontend       │
└───────────────────────────┬────────────────────────────┘
                            │ HTTPS (Bearer Token Auth)
                            ▼
┌────────────────────────────────────────────────────────┐
│     Dedicated SMS Backend / Proxy (`sms-backend`)      │
│   - Hosted on VPS with Guaranteed Static Outbound IPv4 │
│   - Holds provider secrets (BEEM_API_KEY, etc.)        │
│   - Validates E.164 phone numbers (Tanzania +255)      │
│   - Enforces sliding-window rate limiting & logging    │
└───────────────────────────┬────────────────────────────┘
                            │ Guaranteed Static Outbound IPv4 (e.g., 159.65.120.45)
                            ▼
┌────────────────────────────────────────────────────────┐
│       Bulk SMS Gateway (Beem Africa / NextSMS)         │
│   - Whitelist configured: 159.65.120.45                │
│   - Outbound IP matches whitelist -> 200 OK Delivered  │
└────────────────────────────────────────────────────────┘
```

---

## 2. Hosting Options with Guaranteed Static Outbound IPv4

Vercel **cannot** be used as the SMS proxy. You must deploy the included `sms-backend/` service on a host that guarantees a static outbound IPv4:

| Provider | Solution | Estimated Cost | Setup Effort | Static Outbound IP Guarantee |
| :--- | :--- | :--- | :--- | :--- |
| **DigitalOcean** *(Recommended)* | Basic Droplet + Reserved IPv4 | ~$4 - $6 / month | ~10 minutes | **100% Guaranteed** (Reserved IP assigned to droplet) |
| **Hetzner Cloud** | Cloud Server (CX22) | ~€3.79 / month | ~10 minutes | **100% Guaranteed** (Dedicated IPv4 included) |
| **Linode / Akamai** | Nanode 1GB | ~$5 / month | ~10 minutes | **100% Guaranteed** (Static IPv4 included) |
| **AWS** | EC2 t4g.nano + Elastic IP (EIP) | ~$3 - $5 / month | ~15 minutes | **100% Guaranteed** (Elastic IP attached to instance) |
| **Render** | Web Service + Static Outbound IP Add-on | ~$25 / month | ~5 minutes | Managed option with dedicated outbound egress NAT |

---

## 3. Step-by-Step VPS Deployment Guide (DigitalOcean / Ubuntu)

### Step 3.1: Provision VPS & Static IP
1. Create a Droplet on **DigitalOcean** (Ubuntu 22.04 or 24.04 LTS, Basic $4-$6/mo).
2. Go to **Networking > Reserved IPs** in DigitalOcean.
3. Assign a **Reserved IPv4** to your droplet (e.g., `159.65.120.45`). This is your permanent, immutable outbound IPv4 address.

### Step 3.2: Connect and Install Node.js
SSH into your server:
```bash
ssh root@YOUR_SERVER_IP
```

Install Node.js (version 20 or higher) and PM2 process manager:
```bash
# Update packages
apt update && apt upgrade -y

# Install Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs git ufw

# Install PM2 globally
npm install -g pm2
```

### Step 3.3: Clone or Copy the SMS Backend
Copy the `sms-backend/` directory from this repository to your server:
```bash
mkdir -p /opt/milemarket-sms-proxy
cd /opt/milemarket-sms-proxy

# Copy files or clone your repo
# Ensure package.json, tsconfig.json, and src/ are present
```

Install dependencies and build the TypeScript code:
```bash
npm install
npm run build
```

### Step 3.4: Configure Environment Variables
Create your production `.env` file on the server:
```bash
nano .env
```
Paste and fill your production values:
```ini
PORT=4000
NODE_ENV=production

# 32+ character random secret token shared with your Vercel frontend
SMS_PROXY_API_KEY=YOUR_SUPER_SECRET_RANDOM_TOKEN_HERE

# Your Vercel production domains (comma-separated for CORS)
ALLOWED_ORIGINS=https://your-milemarket-app.vercel.app,http://localhost:3000

# Rate limits
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=60
MAX_BATCH_RECIPIENTS=500

# Selected Provider: beem | nextsms | africastalking | generic | mock
SMS_PROVIDER=beem

# Default Sender ID
DEFAULT_SENDER_ID=MILEMARKET

# Provider Credentials (BEEM AFRICA)
BEEM_API_KEY=your_actual_beem_api_key
BEEM_SECRET_KEY=your_actual_beem_secret_key
BEEM_SENDER_ID=MILEMARKET
BEEM_API_URL=https://apisms.beem.africa/v1/send

# Optional NextSMS Credentials (if using nextsms)
# NEXTSMS_USERNAME=your_username
# NEXTSMS_PASSWORD=your_password
# NEXTSMS_SENDER_ID=MILEMARKET
```

### Step 3.5: Query Diagnostic Endpoints & Verify Outbound IPv4
Before submitting your IP to your SMS gateway provider, verify the exact public outbound IPv4 address using the built-in diagnostic endpoints or the CLI script:

#### Method A: Built-in Dedicated Diagnostic Endpoint
The backend exposes dedicated diagnostic endpoints designed for automated and manual verification:

- **JSON Diagnostic**: `GET http://YOUR_SERVER_IP:4000/api/diagnostic/ip` (or `/diagnostic/ip`)
- **Raw IP String**: `GET http://YOUR_SERVER_IP:4000/api/ip/raw` (or `/diagnostic/raw`)

Test via cURL:
```bash
curl -s http://YOUR_SERVER_IP:4000/api/diagnostic/ip
```

Example Response:
```json
{
  "status": "success",
  "endpoint": "/api/diagnostic/ip",
  "publicIpv4": "34.34.246.161",
  "staticOutboundIpv4": "34.34.246.161",
  "format": "IPv4",
  "isValidIpv4": true,
  "verified": true,
  "verifiedAt": "2026-10-08T09:15:55.102Z",
  "sourceReflector": "https://api.ipify.org?format=json",
  "summary": "The server outbound IPv4 address is 34.34.246.161. Submit this exact address to your Bulk SMS gateway provider (e.g. Beem Africa, NextSMS) for IP whitelisting.",
  "whitelistPayload": {
    "label": "MileMarket-SMS-Proxy-Backend",
    "ipAddressToWhitelist": "34.34.246.161",
    "providerInstructions": {
      "beemAfrica": {
        "providerName": "Beem Africa",
        "portalUrl": "https://beem.africa",
        "menu": "Account Settings > Security & API Access > IP Whitelist",
        "ipToSubmit": "34.34.246.161"
      },
      "nextSms": {
        "providerName": "NextSMS",
        "portalUrl": "https://messaging-service.co.tz",
        "menu": "Settings > Security & API Credentials > IP Access List",
        "ipToSubmit": "34.34.246.161"
      }
    }
  }
}
```

#### Method B: Built-in CLI Verification Script
```bash
npm run verify-ip
```
Output:
```
------------------------------------------------------------
MileMarket SMS Proxy - Outbound IPv4 Verification Utility
------------------------------------------------------------
Querying authoritative IP reflectors...
Outbound IPv4:     159.65.120.45
Is Valid IPv4:     YES
Verified At:       2026-10-08T08:30:00.000Z
Source Reflector:  https://api.ipify.org?format=json
------------------------------------------------------------
ACTION REQUIRED:
Log in to your SMS provider dashboard (e.g. Beem Africa)
and whitelist: 159.65.120.45
------------------------------------------------------------
```
> **CRITICAL RULE**: Do NOT claim that your static IP is active or configure the live gateway until this step returns the verified IP address directly from the running host.

### Step 3.6: Start the Service with PM2
```bash
# Start background service
pm2 start dist/server.js --name "milemarket-sms-proxy"

# Enable start on server reboot
pm2 startup
pm2 save
```

### Step 3.7: (Optional) Setup SSL / Reverse Proxy with Nginx & Certbot
To give your SMS proxy a clean HTTPS domain (e.g. `https://sms.yourdomain.com`):
```bash
apt install -y nginx certbot python3-certbot-nginx

# Configure Nginx reverse proxy to port 4000
cat << 'EOF' > /etc/nginx/sites-available/sms-proxy
server {
    server_name sms.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }
}
EOF

ln -s /etc/nginx/sites-available/sms-proxy /etc/nginx/sites-enabled/
nginx -t && systemctl restart nginx

# Obtain free SSL certificate
certbot --nginx -d sms.yourdomain.com --non-interactive --agree-tos -m admin@yourdomain.com
```

---

## 4. How to Configure IP Whitelisting with Your SMS Provider

### 4.1. Beem Africa Whitelisting Procedure
1. Log into your **Beem Africa Portal** at [https://beem.africa](https://beem.africa).
2. Navigate to **Account Settings** or **Developer / API Keys**.
3. Under **Security & IP Access Control**, click **Add Whitelisted IP**.
4. Enter the **verified outbound IPv4 address** obtained in Step 3.5 (e.g. `159.65.120.45`).
5. Set label as `MileMarket Production Backend Proxy`.
6. Save and apply. Note: It may take 2–5 minutes for the telecom gateway cache to synchronize.

### 4.2. NextSMS Whitelisting Procedure
1. Log into [https://nextsms.co.tz](https://nextsms.co.tz).
2. Go to **Settings > Security & API Credentials**.
3. Under **IP Access List**, enter your verified static IPv4 address.
4. Save settings.

---

## 5. Connecting the Vercel Frontend to the SMS Proxy

In your **Vercel Project Settings** (`vercel.com > Your Project > Settings > Environment Variables`):

Add these two environment variables:
1. `VITE_SMS_PROXY_URL`:
   - URL of your deployed proxy backend: `https://sms.yourdomain.com` (or `http://YOUR_SERVER_IP:4000`)
2. `VITE_SMS_PROXY_API_KEY`:
   - The same secret token configured in your backend `.env` (`SMS_PROXY_API_KEY`).

Redeploy the Vercel app or trigger a redeploy from your Git repository.

### Live In-App Verification:
1. Open the MileMarket app.
2. Go to **Settings > Bulk SMS & Static IP Gateway**.
3. Click **"Verify Proxy & Outbound Static IP"**.
4. The system will ping your backend proxy, display the live verified IPv4 address, and confirm provider readiness.
