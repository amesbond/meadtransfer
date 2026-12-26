const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const VALID_STATUSES = ['pending', 'dispatched', 'in_transit', 'delayed', 'delivered'];
const VALID_PRIORITIES = ['normal', 'high', 'urgent'];

function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function isoDateDaysAgo(daysAgo) {
  const d = new Date('2026-12-25T14:00:00-08:00');
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function isoTimeHoursAgo(hoursAgo) {
  const d = new Date('2026-12-25T14:00:00-08:00');
  d.setHours(d.getHours() - hoursAgo);
  return d.toISOString();
}

function buildSeedData() {
  const stores = [
    {
      id: 'DTN',
      code: 'DTN',
      name: 'Downtown Flagship',
      shortName: 'Downtown',
      district: 'Market St · SF',
      manager: 'Elena Morales',
      color: '#1B4D7A',
      capacity: 60,
      mapX: 495,
      mapY: 195
    },
    {
      id: 'NOR',
      code: 'NOR',
      name: 'Northside Gallery',
      shortName: 'Northside',
      district: 'Chestnut St · Marina',
      manager: 'Marcus Chen',
      color: '#2F6F5E',
      capacity: 40,
      mapX: 255,
      mapY: 98
    },
    {
      id: 'WST',
      code: 'WST',
      name: 'Westlake Plaza',
      shortName: 'Westlake',
      district: 'Ocean Ave · West',
      manager: 'Priya Nair',
      color: '#8C5A2B',
      capacity: 45,
      mapX: 160,
      mapY: 280
    },
    {
      id: 'EST',
      code: 'EST',
      name: 'Eastport Commons',
      shortName: 'Eastport',
      district: 'Embarcadero · Pier 14',
      manager: 'Devon Brooks',
      color: '#5B6270',
      capacity: 50,
      mapX: 735,
      mapY: 120
    },
    {
      id: 'HTH',
      code: 'HTH',
      name: 'Hawthorne Studio',
      shortName: 'Hawthorne',
      district: 'Division St · Design Dist.',
      manager: 'Hannah Sato',
      color: '#9A3D4B',
      capacity: 38,
      mapX: 540,
      mapY: 365
    },
    {
      id: 'BAY',
      code: 'BAY',
      name: 'Harbor Warehouse',
      shortName: 'Harbor Hub',
      district: 'Pier 24 · Central Depot',
      manager: 'Tomas Alvarez',
      color: '#3D5A80',
      capacity: 120,
      mapX: 810,
      mapY: 315
    }
  ];

  const products = [
    {
      id: 'prd_1001',
      sku: 'FRN-4028',
      name: 'Alder Lounge Chair (Oat Linen)',
      category: 'Furniture',
      quantity: 4,
      unit: 'units',
      originalLocation: 'BAY',
      currentLocation: 'DTN',
      targetLocation: 'WST',
      status: 'in_transit',
      priority: 'high',
      shipDate: isoDateDaysAgo(3),
      targetDate: isoDateDaysAgo(-1),
      pinnedNote: 'VIP showroom floor refresh at Westlake. Wrap brass legs separately before loading onto the afternoon van.',
      createdAt: isoTimeHoursAgo(74),
      updatedAt: isoTimeHoursAgo(1.2),
      updatedBy: 'Elena Morales',
      notes: [
        {
          id: 'nt_1',
          type: 'system',
          author: 'Tomas Alvarez',
          authorColor: '#3D5A80',
          store: 'BAY',
          text: 'Created transfer from Harbor Warehouse to Westlake Plaza (4 units).',
          tag: 'Created',
          createdAt: isoTimeHoursAgo(74)
        },
        {
          id: 'nt_2',
          type: 'note',
          author: 'Tomas Alvarez',
          authorColor: '#3D5A80',
          store: 'BAY',
          text: 'All four cartons inspected and sealed with corner guards. No fabric blemishes.',
          tag: 'Verified',
          createdAt: isoTimeHoursAgo(68)
        },
        {
          id: 'nt_3',
          type: 'system',
          author: 'Elena Morales',
          authorColor: '#1B4D7A',
          store: 'DTN',
          text: 'Moved current location from Harbor Warehouse → Downtown Flagship (consolidation stop).',
          tag: 'Location',
          createdAt: isoTimeHoursAgo(5)
        },
        {
          id: 'nt_4',
          type: 'note',
          author: 'Elena Morales',
          authorColor: '#1B4D7A',
          store: 'DTN',
          text: 'Staged at Bay 2 awaiting cross-town courier. Expected at Westlake before 11 AM tomorrow.',
          tag: 'Transfer Ready',
          createdAt: isoTimeHoursAgo(1.2)
        }
      ]
    },
    {
      id: 'prd_1002',
      sku: 'LGT-1184',
      name: 'Brushed Brass Linear Pendant 48"',
      category: 'Lighting',
      quantity: 6,
      unit: 'boxes',
      originalLocation: 'EST',
      currentLocation: 'EST',
      targetLocation: 'NOR',
      status: 'delayed',
      priority: 'urgent',
      shipDate: isoDateDaysAgo(5),
      targetDate: isoDateDaysAgo(2),
      pinnedNote: 'Hold lifted after canopy bracket replacement arrived. Needs expedited courier to Northside Gallery.',
      createdAt: isoTimeHoursAgo(125),
      updatedAt: isoTimeHoursAgo(0.4),
      updatedBy: 'Devon Brooks',
      notes: [
        {
          id: 'nt_5',
          type: 'system',
          author: 'Devon Brooks',
          authorColor: '#5B6270',
          store: 'EST',
          text: 'Created transfer from Eastport Commons to Northside Gallery (6 boxes).',
          tag: 'Created',
          createdAt: isoTimeHoursAgo(125)
        },
        {
          id: 'nt_6',
          type: 'note',
          author: 'Devon Brooks',
          authorColor: '#5B6270',
          store: 'EST',
          text: 'Paused dispatch — one box was missing mounting canopy hardware. Replacement pulled from display stock.',
          tag: 'Delay',
          createdAt: isoTimeHoursAgo(26)
        },
        {
          id: 'nt_7',
          type: 'note',
          author: 'Marcus Chen',
          authorColor: '#2F6F5E',
          store: 'NOR',
          text: 'Installer is confirmed for Dec 27 morning. Please message when courier scans out.',
          tag: 'Customer Hold',
          createdAt: isoTimeHoursAgo(0.4)
        }
      ]
    },
    {
      id: 'prd_1003',
      sku: 'CER-8820',
      name: 'Kinto Stoneware Espresso Set (6pc)',
      category: 'Homeware',
      quantity: 18,
      unit: 'sets',
      originalLocation: 'BAY',
      currentLocation: 'HTH',
      targetLocation: 'HTH',
      status: 'delivered',
      priority: 'normal',
      shipDate: isoDateDaysAgo(6),
      targetDate: isoDateDaysAgo(2),
      pinnedNote: 'Received intact and checked into backroom shelf C4. Ready for weekend table display.',
      createdAt: isoTimeHoursAgo(148),
      updatedAt: isoTimeHoursAgo(19),
      updatedBy: 'Hannah Sato',
      notes: [
        {
          id: 'nt_8',
          type: 'system',
          author: 'Tomas Alvarez',
          authorColor: '#3D5A80',
          store: 'BAY',
          text: 'Created transfer from Harbor Warehouse to Hawthorne Studio (18 sets).',
          tag: 'Created',
          createdAt: isoTimeHoursAgo(148)
        },
        {
          id: 'nt_9',
          type: 'system',
          author: 'Hannah Sato',
          authorColor: '#9A3D4B',
          store: 'HTH',
          text: 'Arrived at target location Hawthorne Studio. Status changed to Delivered.',
          tag: 'Delivered',
          createdAt: isoTimeHoursAgo(19)
        },
        {
          id: 'nt_10',
          type: 'note',
          author: 'Hannah Sato',
          authorColor: '#9A3D4B',
          store: 'HTH',
          text: 'Zero breakage across all 18 sets. Logged into POS receiving sheet #419.',
          tag: 'Verified',
          createdAt: isoTimeHoursAgo(19)
        }
      ]
    },
    {
      id: 'prd_1004',
      sku: 'TEX-3310',
      name: 'Merino Bouclé Throw — Warm Fog',
      category: 'Textiles',
      quantity: 24,
      unit: 'units',
      originalLocation: 'NOR',
      currentLocation: 'DTN',
      targetLocation: 'EST',
      status: 'in_transit',
      priority: 'normal',
      shipDate: isoDateDaysAgo(1),
      targetDate: isoDateDaysAgo(-2),
      pinnedNote: 'Rebalancing post-holiday stock from Northside to Eastport waterfront display.',
      createdAt: isoTimeHoursAgo(30),
      updatedAt: isoTimeHoursAgo(2.8),
      updatedBy: 'Marcus Chen',
      notes: [
        {
          id: 'nt_11',
          type: 'system',
          author: 'Marcus Chen',
          authorColor: '#2F6F5E',
          store: 'NOR',
          text: 'Created transfer from Northside Gallery to Eastport Commons (24 units).',
          tag: 'Created',
          createdAt: isoTimeHoursAgo(30)
        },
        {
          id: 'nt_12',
          type: 'note',
          author: 'Elena Morales',
          authorColor: '#1B4D7A',
          store: 'DTN',
          text: 'Cross-docked at Downtown with the evening shuttle manifest #88.',
          tag: 'Condition',
          createdAt: isoTimeHoursAgo(2.8)
        }
      ]
    },
    {
      id: 'prd_1005',
      sku: 'AUD-5502',
      name: 'Acoustic Felt Wall Panels (Charcoal)',
      category: 'Architectural',
      quantity: 12,
      unit: 'packs',
      originalLocation: 'WST',
      currentLocation: 'BAY',
      targetLocation: 'DTN',
      status: 'dispatched',
      priority: 'normal',
      shipDate: isoDateDaysAgo(0),
      targetDate: isoDateDaysAgo(-3),
      pinnedNote: 'Leftover unopened packs from Westlake listening room remodel returning via Harbor.',
      createdAt: isoTimeHoursAgo(16),
      updatedAt: isoTimeHoursAgo(4.5),
      updatedBy: 'Priya Nair',
      notes: [
        {
          id: 'nt_13',
          type: 'system',
          author: 'Priya Nair',
          authorColor: '#8C5A2B',
          store: 'WST',
          text: 'Created transfer from Westlake Plaza to Downtown Flagship (12 packs).',
          tag: 'Created',
          createdAt: isoTimeHoursAgo(16)
        },
        {
          id: 'nt_14',
          type: 'note',
          author: 'Tomas Alvarez',
          authorColor: '#3D5A80',
          store: 'BAY',
          text: 'Checked into Harbor rack B2. Scheduled on Monday morning flatbed route.',
          tag: 'Transfer Ready',
          createdAt: isoTimeHoursAgo(4.5)
        }
      ]
    },
    {
      id: 'prd_1006',
      sku: 'FRN-7120',
      name: 'White Oak Dining Bench 72"',
      category: 'Furniture',
      quantity: 2,
      unit: 'units',
      originalLocation: 'DTN',
      currentLocation: 'HTH',
      targetLocation: 'NOR',
      status: 'in_transit',
      priority: 'high',
      shipDate: isoDateDaysAgo(2),
      targetDate: isoDateDaysAgo(-1),
      pinnedNote: 'Keep flat on padded blankets — oiled oak top is sensitive to moisture.',
      createdAt: isoTimeHoursAgo(54),
      updatedAt: isoTimeHoursAgo(3.1),
      updatedBy: 'Hannah Sato',
      notes: [
        {
          id: 'nt_15',
          type: 'note',
          author: 'Hannah Sato',
          authorColor: '#9A3D4B',
          store: 'HTH',
          text: 'Transferred via Hawthorne briefly to swap out one bench with a smoother grain finish.',
          tag: 'Condition',
          createdAt: isoTimeHoursAgo(3.1)
        }
      ]
    },
    {
      id: 'prd_1007',
      sku: 'APP-2091',
      name: 'Canvas Weekender Tote (Moss)',
      category: 'Accessories',
      quantity: 15,
      unit: 'units',
      originalLocation: 'BAY',
      currentLocation: 'BAY',
      targetLocation: 'EST',
      status: 'pending',
      priority: 'normal',
      shipDate: isoDateDaysAgo(-1),
      targetDate: isoDateDaysAgo(-4),
      pinnedNote: 'Picking queued for Dec 26 morning shift. Include brass luggage tags inside pocket.',
      createdAt: isoTimeHoursAgo(9),
      updatedAt: isoTimeHoursAgo(6),
      updatedBy: 'Tomas Alvarez',
      notes: [
        {
          id: 'nt_16',
          type: 'note',
          author: 'Tomas Alvarez',
          authorColor: '#3D5A80',
          store: 'BAY',
          text: 'Waiting on updated SKU barcode labels from merchandising before sealing.',
          tag: 'Transfer Ready',
          createdAt: isoTimeHoursAgo(6)
        }
      ]
    },
    {
      id: 'prd_1008',
      sku: 'FRN-4095',
      name: 'Travertine Plinth Side Table',
      category: 'Furniture',
      quantity: 3,
      unit: 'units',
      originalLocation: 'HTH',
      currentLocation: 'WST',
      targetLocation: 'WST',
      status: 'delivered',
      priority: 'high',
      shipDate: isoDateDaysAgo(7),
      targetDate: isoDateDaysAgo(3),
      pinnedNote: 'Two units placed in front window vignette; third held wrapped in stockroom.',
      createdAt: isoTimeHoursAgo(170),
      updatedAt: isoTimeHoursAgo(42),
      updatedBy: 'Priya Nair',
      notes: [
        {
          id: 'nt_17',
          type: 'system',
          author: 'Priya Nair',
          authorColor: '#8C5A2B',
          store: 'WST',
          text: 'Arrived at target location Westlake Plaza. Status changed to Delivered.',
          tag: 'Delivered',
          createdAt: isoTimeHoursAgo(42)
        }
      ]
    },
    {
      id: 'prd_1009',
      sku: 'OPT-6140',
      name: 'Arched Floor Mirror — Smoked Oak',
      category: 'Decor',
      quantity: 2,
      unit: 'crates',
      originalLocation: 'NOR',
      currentLocation: 'NOR',
      targetLocation: 'BAY',
      status: 'dispatched',
      priority: 'high',
      shipDate: isoDateDaysAgo(0),
      targetDate: isoDateDaysAgo(-2),
      pinnedNote: 'Glass crates MUST remain upright. Lift-gate van booked for 3:00 PM pickup.',
      createdAt: isoTimeHoursAgo(12),
      updatedAt: isoTimeHoursAgo(0.9),
      updatedBy: 'Marcus Chen',
      notes: [
        {
          id: 'nt_18',
          type: 'note',
          author: 'Marcus Chen',
          authorColor: '#2F6F5E',
          store: 'NOR',
          text: 'Both crates strapped on upright A-frame dolly at loading door.',
          tag: 'Verified',
          createdAt: isoTimeHoursAgo(0.9)
        }
      ]
    },
    {
      id: 'prd_1010',
      sku: 'KIT-9421',
      name: 'Cast Iron Dutch Oven 5.5qt (Slate)',
      category: 'Homeware',
      quantity: 9,
      unit: 'boxes',
      originalLocation: 'EST',
      currentLocation: 'DTN',
      targetLocation: 'DTN',
      status: 'delivered',
      priority: 'normal',
      shipDate: isoDateDaysAgo(4),
      targetDate: isoDateDaysAgo(1),
      pinnedNote: 'Emergency replenishment after weekend cooking demo sold out all floor stock.',
      createdAt: isoTimeHoursAgo(98),
      updatedAt: isoTimeHoursAgo(10),
      updatedBy: 'Elena Morales',
      notes: [
        {
          id: 'nt_19',
          type: 'system',
          author: 'Elena Morales',
          authorColor: '#1B4D7A',
          store: 'DTN',
          text: 'Arrived at target location Downtown Flagship. Status changed to Delivered.',
          tag: 'Delivered',
          createdAt: isoTimeHoursAgo(10)
        }
      ]
    },
    {
      id: 'prd_1011',
      sku: 'LGT-1290',
      name: 'Opal Glass Table Lamp (Matte Black)',
      category: 'Lighting',
      quantity: 8,
      unit: 'boxes',
      originalLocation: 'WST',
      currentLocation: 'EST',
      targetLocation: 'HTH',
      status: 'delayed',
      priority: 'high',
      shipDate: isoDateDaysAgo(4),
      targetDate: isoDateDaysAgo(1),
      pinnedNote: 'Misrouted to Eastport on Dec 23 van. Flagged for morning transfer down to Hawthorne.',
      createdAt: isoTimeHoursAgo(102),
      updatedAt: isoTimeHoursAgo(1.8),
      updatedBy: 'Devon Brooks',
      notes: [
        {
          id: 'nt_20',
          type: 'note',
          author: 'Devon Brooks',
          authorColor: '#5B6270',
          store: 'EST',
          text: 'Located all 8 cartons intact in Eastport overflow aisle. Repacked with orange Hawthorne tags.',
          tag: 'Delay',
          createdAt: isoTimeHoursAgo(1.8)
        }
      ]
    },
    {
      id: 'prd_1012',
      sku: 'FRN-5018',
      name: 'Sculpted Walnut Stool (Pair)',
      category: 'Furniture',
      quantity: 5,
      unit: 'pairs',
      originalLocation: 'HTH',
      currentLocation: 'BAY',
      targetLocation: 'NOR',
      status: 'in_transit',
      priority: 'normal',
      shipDate: isoDateDaysAgo(2),
      targetDate: isoDateDaysAgo(-2),
      pinnedNote: 'Check felt glide pads upon receipt at Northside.',
      createdAt: isoTimeHoursAgo(48),
      updatedAt: isoTimeHoursAgo(7.2),
      updatedBy: 'Tomas Alvarez',
      notes: [
        {
          id: 'nt_21',
          type: 'note',
          author: 'Tomas Alvarez',
          authorColor: '#3D5A80',
          store: 'BAY',
          text: 'Queued with afternoon Northside shuttle alongside mirror return run.',
          tag: 'Transfer Ready',
          createdAt: isoTimeHoursAgo(7.2)
        }
      ]
    }
  ];

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    stores,
    products
  };
}

let db = null;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadDB() {
  ensureDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.stores) && Array.isArray(parsed.products)) {
        db = parsed;
        return;
      }
    } catch (err) {
      console.error('Failed to read DB file, reseeding:', err.message);
    }
  }
  db = buildSeedData();
  saveDB();
}

function saveDB() {
  ensureDataDir();
  db.updatedAt = new Date().toISOString();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

// ------------------------------------------------------------
// Real-time SSE & Multi-User Presence
// ------------------------------------------------------------
const sseClients = new Map(); // clientId -> { res, user, viewingProductId, connectedAt, lastSeen }

function getPresenceList() {
  const seen = new Map();
  for (const [clientId, client] of sseClients.entries()) {
    const key = client.user?.id || clientId;
    seen.set(key, {
      clientId,
      userId: client.user?.id || clientId,
      name: client.user?.name || 'Guest',
      role: client.user?.role || 'Staff',
      store: client.user?.store || 'DTN',
      color: client.user?.color || '#1B4D7A',
      viewingProductId: client.viewingProductId || null,
      lastSeen: client.lastSeen
    });
  }
  return Array.from(seen.values());
}

function broadcast(event, payload, excludeClientId = null) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [id, client] of sseClients.entries()) {
    if (excludeClientId && id === excludeClientId) continue;
    try {
      client.res.write(frame);
    } catch {
      sseClients.delete(id);
    }
  }
}

function broadcastPresence() {
  broadcast('presence', { users: getPresenceList(), count: sseClients.size });
}

// Clean up stale SSE heartbeats every 25s
setInterval(() => {
  const ping = `: ping ${Date.now()}\n\n`;
  for (const [id, client] of sseClients.entries()) {
    try {
      client.res.write(ping);
    } catch {
      sseClients.delete(id);
    }
  }
}, 25000);

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------
function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function getStoreName(storeId) {
  const s = db.stores.find((st) => st.id === storeId);
  return s ? s.name : storeId;
}

function isValidStore(storeId) {
  return db.stores.some((st) => st.id === storeId);
}

function sanitizeActor(actor) {
  return {
    name: String(actor?.name || 'Team Member').trim().slice(0, 48) || 'Team Member',
    color: /^#[0-9a-fA-F]{6}$/.test(actor?.color || '') ? actor.color : '#1B4D7A',
    store: isValidStore(actor?.store) ? actor.store : db.stores[0].id
  };
}

function sanitizeDate(val, fallback) {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function sanitizeText(val, max = 500) {
  return String(val ?? '').trim().slice(0, max);
}

function formatStatusLabel(status) {
  const labels = {
    pending: 'Pending',
    dispatched: 'Dispatched',
    in_transit: 'In Transit',
    delayed: 'Delayed',
    delivered: 'Delivered'
  };
  return labels[status] || status;
}

// ------------------------------------------------------------
// HTTP Server
// ------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  // CORS friendly for local previews
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    // SSE Stream
    if (req.method === 'GET' && pathname === '/api/events') {
      const clientId = url.searchParams.get('clientId') || uid('cli');
      const userName = sanitizeText(url.searchParams.get('name') || 'Team Member', 48);
      const userRole = sanitizeText(url.searchParams.get('role') || 'Store Lead', 36);
      const userStore = url.searchParams.get('store') || 'DTN';
      const userColor = /^#[0-9a-fA-F]{6}$/.test(url.searchParams.get('color') || '')
        ? url.searchParams.get('color')
        : '#1B4D7A';
      const userId = sanitizeText(url.searchParams.get('userId') || clientId, 64);

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });

      const client = {
        res,
        user: {
          id: userId,
          name: userName,
          role: userRole,
          store: isValidStore(userStore) ? userStore : 'DTN',
          color: userColor
        },
        viewingProductId: null,
        connectedAt: new Date().toISOString(),
        lastSeen: new Date().toISOString()
      };
      sseClients.set(clientId, client);

      // Send initial snapshot immediately
      res.write(
        `event: init\ndata: ${JSON.stringify({
          clientId,
          version: db.version,
          stores: db.stores,
          products: db.products,
          presence: getPresenceList()
        })}\n\n`
      );

      broadcastPresence();

      req.on('close', () => {
        sseClients.delete(clientId);
        broadcastPresence();
      });
      return;
    }

    // Presence update (user profile or currently viewing product)
    if (req.method === 'POST' && pathname === '/api/presence') {
      const body = await readBody(req);
      const client = sseClients.get(body.clientId);
      if (client) {
        if (body.name) client.user.name = sanitizeText(body.name, 48);
        if (body.role) client.user.role = sanitizeText(body.role, 36);
        if (body.store && isValidStore(body.store)) client.user.store = body.store;
        if (body.color && /^#[0-9a-fA-F]{6}$/.test(body.color)) client.user.color = body.color;
        if ('viewingProductId' in body) {
          client.viewingProductId = body.viewingProductId || null;
        }
        client.lastSeen = new Date().toISOString();
        broadcastPresence();
      }
      return sendJSON(res, 200, { ok: true, presence: getPresenceList() });
    }

    // Full state snapshot
    if (req.method === 'GET' && pathname === '/api/state') {
      return sendJSON(res, 200, {
        version: db.version,
        updatedAt: db.updatedAt,
        stores: db.stores,
        products: db.products,
        presence: getPresenceList()
      });
    }

    // Create product transfer
    if (req.method === 'POST' && pathname === '/api/products') {
      const body = await readBody(req);
      const name = sanitizeText(body.name, 120);
      if (!name) return sendJSON(res, 400, { error: 'Product name is required.' });

      const originalLocation = isValidStore(body.originalLocation) ? body.originalLocation : db.stores[0].id;
      const targetLocation = isValidStore(body.targetLocation) ? body.targetLocation : db.stores[1].id;
      const currentLocation = isValidStore(body.currentLocation) ? body.currentLocation : originalLocation;
      const status = VALID_STATUSES.includes(body.status)
        ? body.status
        : currentLocation === targetLocation && originalLocation !== targetLocation
          ? 'delivered'
          : 'pending';
      const priority = VALID_PRIORITIES.includes(body.priority) ? body.priority : 'normal';
      const today = new Date('2026-12-25T14:00:00-08:00').toISOString().slice(0, 10);
      const shipDate = sanitizeDate(body.shipDate, today);
      const targetDate = sanitizeDate(body.targetDate, isoDateDaysAgo(-2));
      const actor = sanitizeActor(body.actor);
      const now = new Date().toISOString();

      const product = {
        id: uid('prd'),
        sku: sanitizeText(body.sku, 32).toUpperCase() || `TRN-${Math.floor(1000 + Math.random() * 9000)}`,
        name,
        category: sanitizeText(body.category, 40) || 'General',
        quantity: Math.max(1, Math.min(99999, Math.round(Number(body.quantity) || 1))),
        unit: sanitizeText(body.unit, 20) || 'units',
        originalLocation,
        currentLocation,
        targetLocation,
        status,
        priority,
        shipDate,
        targetDate,
        pinnedNote: sanitizeText(body.pinnedNote, 1000),
        createdAt: now,
        updatedAt: now,
        updatedBy: actor.name,
        notes: [
          {
            id: uid('nt'),
            type: 'system',
            author: actor.name,
            authorColor: actor.color,
            store: originalLocation,
            text: `Created transfer from ${getStoreName(originalLocation)} to ${getStoreName(targetLocation)} (${Math.max(1, Math.round(Number(body.quantity) || 1))} ${sanitizeText(body.unit, 20) || 'units'}).`,
            tag: 'Created',
            createdAt: now
          }
        ]
      };

      if (product.pinnedNote) {
        product.notes.push({
          id: uid('nt'),
          type: 'note',
          author: actor.name,
          authorColor: actor.color,
          store: actor.store,
          text: product.pinnedNote,
          tag: 'Note',
          createdAt: now
        });
      }

      db.products.unshift(product);
      db.version += 1;
      saveDB();

      const eventPayload = {
        version: db.version,
        product,
        actor: actor.name,
        actorColor: actor.color,
        clientId: body.clientId || null,
        summary: `${actor.name} logged ${product.name} (${originalLocation} → ${targetLocation})`
      };
      broadcast('product_created', eventPayload);
      return sendJSON(res, 201, { version: db.version, product });
    }

    // Match /api/products/:id and nested routes
    const productMatch = pathname.match(/^\/api\/products\/([^/]+)(\/.*)?$/);
    if (productMatch) {
      const productId = productMatch[1];
      const subPath = productMatch[2] || '';
      const product = db.products.find((p) => p.id === productId);
      if (!product) {
        return sendJSON(res, 404, { error: 'Product not found.' });
      }

      // Add note
      if (req.method === 'POST' && subPath === '/notes') {
        const body = await readBody(req);
        const text = sanitizeText(body.text, 1500);
        if (!text) return sendJSON(res, 400, { error: 'Note text is required.' });
        const actor = sanitizeActor(body.actor);
        const now = new Date().toISOString();
        const note = {
          id: uid('nt'),
          type: 'note',
          author: actor.name,
          authorColor: actor.color,
          store: isValidStore(body.store) ? body.store : actor.store,
          text,
          tag: sanitizeText(body.tag, 24) || 'Note',
          createdAt: now
        };
        product.notes.push(note);
        product.updatedAt = now;
        product.updatedBy = actor.name;
        db.version += 1;
        saveDB();

        broadcast('product_updated', {
          version: db.version,
          product,
          actor: actor.name,
          actorColor: actor.color,
          clientId: body.clientId || null,
          changeType: 'note',
          summary: `${actor.name} added a note on ${product.name}`
        });
        return sendJSON(res, 201, { version: db.version, note, product });
      }

      // Delete note
      const noteMatch = subPath.match(/^\/notes\/([^/]+)$/);
      if (req.method === 'DELETE' && noteMatch) {
        const noteId = noteMatch[1];
        const idx = product.notes.findIndex((n) => n.id === noteId);
        if (idx === -1) return sendJSON(res, 404, { error: 'Note not found.' });
        const clientId = url.searchParams.get('clientId') || null;
        product.notes.splice(idx, 1);
        product.updatedAt = new Date().toISOString();
        db.version += 1;
        saveDB();

        broadcast('product_updated', {
          version: db.version,
          product,
          clientId,
          changeType: 'note_deleted',
          summary: `Removed a note on ${product.name}`
        });
        return sendJSON(res, 200, { version: db.version, product });
      }

      // Update product
      if (req.method === 'PATCH' && subPath === '') {
        const body = await readBody(req);
        const actor = sanitizeActor(body.actor);
        const now = new Date().toISOString();
        const logs = [];
        let summary = `${actor.name} updated ${product.name}`;

        if (typeof body.name === 'string' && body.name.trim()) {
          const next = sanitizeText(body.name, 120);
          if (next !== product.name) {
            product.name = next;
          }
        }
        if (typeof body.sku === 'string' && body.sku.trim()) {
          product.sku = sanitizeText(body.sku, 32).toUpperCase();
        }
        if (typeof body.category === 'string' && body.category.trim()) {
          product.category = sanitizeText(body.category, 40);
        }
        if (body.quantity !== undefined) {
          const qty = Math.max(1, Math.min(99999, Math.round(Number(body.quantity) || 1)));
          product.quantity = qty;
        }
        if (typeof body.unit === 'string' && body.unit.trim()) {
          product.unit = sanitizeText(body.unit, 20);
        }
        if (body.priority && VALID_PRIORITIES.includes(body.priority)) {
          product.priority = body.priority;
        }

        if (body.originalLocation && isValidStore(body.originalLocation) && body.originalLocation !== product.originalLocation) {
          const prev = product.originalLocation;
          product.originalLocation = body.originalLocation;
          logs.push({
            text: `Original location updated: ${getStoreName(prev)} → ${getStoreName(product.originalLocation)}.`,
            tag: 'Location'
          });
        }

        if (body.targetLocation && isValidStore(body.targetLocation) && body.targetLocation !== product.targetLocation) {
          const prev = product.targetLocation;
          product.targetLocation = body.targetLocation;
          logs.push({
            text: `Target location updated: ${getStoreName(prev)} → ${getStoreName(product.targetLocation)}.`,
            tag: 'Location'
          });
          summary = `${actor.name} changed target for ${product.name} to ${getStoreName(product.targetLocation)}`;
        }

        if (body.currentLocation && isValidStore(body.currentLocation) && body.currentLocation !== product.currentLocation) {
          const prev = product.currentLocation;
          product.currentLocation = body.currentLocation;
          const arrived = product.currentLocation === product.targetLocation;
          logs.push({
            text: arrived
              ? `Arrived at target location ${getStoreName(product.currentLocation)} (from ${getStoreName(prev)}).`
              : `Moved current location: ${getStoreName(prev)} → ${getStoreName(product.currentLocation)}.`,
            tag: arrived ? 'Delivered' : 'Location'
          });
          summary = `${actor.name} moved ${product.name} to ${getStoreName(product.currentLocation)}`;

          // Smart status transition on arrival if caller didn't explicitly pick a different status
          if (arrived && !body.status) {
            product.status = 'delivered';
          } else if (!arrived && product.status === 'delivered' && !body.status) {
            product.status = 'in_transit';
          } else if (!arrived && product.status === 'pending' && !body.status) {
            product.status = 'in_transit';
          }
        }

        if (body.status && VALID_STATUSES.includes(body.status) && body.status !== product.status) {
          const prevStatus = product.status;
          product.status = body.status;
          logs.push({
            text: `Status changed: ${formatStatusLabel(prevStatus)} → ${formatStatusLabel(product.status)}.`,
            tag: product.status === 'delivered' ? 'Delivered' : product.status === 'delayed' ? 'Delay' : 'Status'
          });
          if (!summary.includes('moved')) {
            summary = `${actor.name} marked ${product.name} as ${formatStatusLabel(product.status)}`;
          }
        }

        if (body.shipDate) {
          const next = sanitizeDate(body.shipDate, product.shipDate);
          if (next !== product.shipDate) {
            product.shipDate = next;
            logs.push({ text: `Ship date updated to ${next}.`, tag: 'Date' });
          }
        }

        if (body.targetDate) {
          const next = sanitizeDate(body.targetDate, product.targetDate);
          if (next !== product.targetDate) {
            product.targetDate = next;
            logs.push({ text: `Target date updated to ${next}.`, tag: 'Date' });
          }
        }

        if (typeof body.pinnedNote === 'string') {
          const next = sanitizeText(body.pinnedNote, 1000);
          if (next !== product.pinnedNote) {
            product.pinnedNote = next;
            if (!logs.length) {
              summary = `${actor.name} updated the summary note on ${product.name}`;
            }
          }
        }

        for (const entry of logs) {
          product.notes.push({
            id: uid('nt'),
            type: 'system',
            author: actor.name,
            authorColor: actor.color,
            store: actor.store,
            text: entry.text,
            tag: entry.tag,
            createdAt: now
          });
        }

        product.updatedAt = now;
        product.updatedBy = actor.name;
        db.version += 1;
        saveDB();

        broadcast('product_updated', {
          version: db.version,
          product,
          actor: actor.name,
          actorColor: actor.color,
          clientId: body.clientId || null,
          changeType: 'update',
          summary
        });
        return sendJSON(res, 200, { version: db.version, product });
      }

      // Delete product
      if (req.method === 'DELETE' && subPath === '') {
        const idx = db.products.findIndex((p) => p.id === productId);
        const [removed] = db.products.splice(idx, 1);
        const clientId = url.searchParams.get('clientId') || null;
        const actorName = sanitizeText(url.searchParams.get('actor') || 'Team Member', 48);
        db.version += 1;
        saveDB();

        broadcast('product_deleted', {
          version: db.version,
          id: removed.id,
          name: removed.name,
          actor: actorName,
          clientId,
          summary: `${actorName} removed ${removed.name}`
        });
        return sendJSON(res, 200, { version: db.version, ok: true });
      }
    }

    // Update store metadata
    const storeMatch = pathname.match(/^\/api\/stores\/([^/]+)$/);
    if (req.method === 'PATCH' && storeMatch) {
      const storeId = storeMatch[1];
      const store = db.stores.find((s) => s.id === storeId);
      if (!store) return sendJSON(res, 404, { error: 'Store not found.' });
      const body = await readBody(req);
      if (typeof body.code === 'string' && body.code.trim()) {
        store.code = body.code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6) || store.code;
      }
      if (typeof body.name === 'string' && body.name.trim()) {
        store.name = sanitizeText(body.name, 48);
      }
      if (typeof body.shortName === 'string' && body.shortName.trim()) {
        store.shortName = sanitizeText(body.shortName, 20);
      } else if (typeof body.name === 'string' && body.name.trim() && !store.shortName) {
        store.shortName = sanitizeText(body.name.split(' ')[0], 20);
      }
      if (typeof body.district === 'string') {
        store.district = sanitizeText(body.district, 60);
      }
      if (typeof body.manager === 'string') {
        store.manager = sanitizeText(body.manager, 48);
      }
      if (typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color.trim())) {
        store.color = body.color.trim();
      }
      if (typeof body.capacity === 'number' && Number.isFinite(body.capacity)) {
        store.capacity = Math.max(5, Math.min(500, Math.round(body.capacity)));
      }
      db.version += 1;
      saveDB();

      broadcast('stores_updated', {
        version: db.version,
        stores: db.stores,
        clientId: body.clientId || null,
        summary: `Updated store details for ${store.name}`
      });
      return sendJSON(res, 200, { version: db.version, store, stores: db.stores });
    }

    // Export CSV
    if (req.method === 'GET' && pathname === '/api/export') {
      const escapeCsv = (val) => {
        const s = String(val ?? '');
        if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
        return s;
      };
      const headers = [
        'SKU',
        'Product Name',
        'Category',
        'Quantity',
        'Unit',
        'Original Location',
        'Current Location',
        'Target Location',
        'Status',
        'Priority',
        'Ship Date',
        'Target Date',
        'Last Updated',
        'Updated By',
        'Summary Note',
        'Note Count'
      ];
      const rows = db.products.map((p) => [
        p.sku,
        p.name,
        p.category,
        p.quantity,
        p.unit,
        getStoreName(p.originalLocation),
        getStoreName(p.currentLocation),
        getStoreName(p.targetLocation),
        formatStatusLabel(p.status),
        p.priority,
        p.shipDate,
        p.targetDate,
        p.updatedAt,
        p.updatedBy,
        p.pinnedNote,
        p.notes.filter((n) => n.type === 'note').length
      ]);
      const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="relay-store-transfers.csv"',
        'Cache-Control': 'no-store'
      });
      res.end(csv);
      return;
    }

    // Static assets
    let filePath = pathname === '/' ? '/index.html' : pathname;
    filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
    const resolved = path.join(PUBLIC_DIR, filePath);

    if (!resolved.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
      });
      fs.createReadStream(resolved).pipe(res);
      return;
    }

    // SPA fallback
    const indexPath = path.join(PUBLIC_DIR, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(indexPath).pipe(res);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    console.error('Server error:', err);
    sendJSON(res, 500, { error: err.message || 'Internal server error' });
  }
});

loadDB();

server.listen(PORT, HOST, () => {
  console.log(`Relay 6-Store Tracker running at http://localhost:${PORT}`);
});
