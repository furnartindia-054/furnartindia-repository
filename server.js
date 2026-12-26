import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import { pool, initDb } from './db.js';

const app = express();
app.use(express.json({ limit: '64kb' }));
const origins = (process.env.CRM_ORIGIN || '').split(',').map(x => x.trim()).filter(Boolean);
app.use(cors({ origin(origin, cb) {
  if (!origin || origins.includes('*') || origins.includes(origin)) return cb(null, true);
  return cb(new Error('Origin not allowed by CRM_ORIGIN'));
}}));

function requireKey(req, res, next) {
  const expected = process.env.CRM_API_KEY;
  const supplied = req.get('x-api-key') || '';
  if (!expected) return res.status(503).json({ success:false, message:'CRM_API_KEY is not configured.' });
  const a = Buffer.from(supplied), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ success:false, message:'Unauthorised. Check the CRM API key.' });
  next();
}
app.get('/health', (_req,res) => res.json({ success:true, service:'furnartindia-crm-agent', status:'healthy' }));
app.post('/api/crm-agent', requireKey, async (req,res) => {
  try {
    const { action, customer, channel, message, scheduledFor, customerConsent, idempotencyKey } = req.body || {};
    if (action === 'ping') return res.json({ success:true, message:'FURN ART INDIA backend connection successful.' });
    if (action === 'schedule_followup') {
      if (!customer?.id || !customer?.phone && !customer?.email) return res.status(400).json({success:false,message:'Customer ID and a phone number or email are required.'});
      if (!customerConsent) return res.status(400).json({success:false,message:'Customer consent is required.'});
      if (!['whatsapp','facebook','instagram','linkedin','x','telegram','sms','email'].includes(channel)) return res.status(400).json({success:false,message:'Unsupported channel.'});
      if (!message?.trim() || !scheduledFor) return res.status(400).json({success:false,message:'Message and scheduled time are required.'});
      const match = String(scheduledFor).match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})\|/);
      if (!match) return res.status(400).json({success:false,message:'Invalid schedule format.'});
      const scheduledAt = new Date(`${match[1]}T${match[2]}:00+05:30`);
      if (Number.isNaN(scheduledAt.getTime())) return res.status(400).json({success:false,message:'Invalid schedule date/time.'});
      const key = idempotencyKey || `${customer.id}-${scheduledFor}`;
      const q = await pool.query(`INSERT INTO agent_followups
        (idempotency_key,customer_id,customer_name,phone,email,product,channel,message,scheduled_at,consent_confirmed)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true)
        ON CONFLICT(idempotency_key) DO UPDATE SET customer_name=EXCLUDED.customer_name, phone=EXCLUDED.phone,
        email=EXCLUDED.email, product=EXCLUDED.product, channel=EXCLUDED.channel, message=EXCLUDED.message,
        scheduled_at=EXCLUDED.scheduled_at, consent_confirmed=true, status='scheduled', last_error=NULL, updated_at=NOW()
        RETURNING id,status,scheduled_at`, [key, customer.id, customer.name || null, customer.phone || null, customer.email || null, customer.product || null, channel, message.trim(), scheduledAt]);
      return res.json({success:true,message:'Follow-up saved on the server. It will be checked by the Railway scheduled worker.',followup:q.rows[0]});
    }
    if (action === 'start_ai_call') return res.status(501).json({success:false,message:'AI calling provider is not configured yet. No call was placed.'});
    if (action === 'send_followup_message') return res.status(400).json({success:false,message:'Use schedule_followup; delivery is handled by the server worker.'});
    return res.status(400).json({success:false,message:'Unknown action.'});
  } catch (err) {
    console.error(err);
    return res.status(500).json({success:false,message:'Backend error. Check Railway logs.'});
  }
});

const port = Number(process.env.PORT || 3000);
await initDb();
app.listen(port, '0.0.0.0', () => console.log(`FURN ART INDIA agent API listening on ${port}`));
