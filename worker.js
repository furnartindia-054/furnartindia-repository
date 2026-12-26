import 'dotenv/config';
import { pool, initDb } from './db.js';

async function sendWhatsApp(row) {
  const { WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, GRAPH_API_VERSION = 'v23.0' } = process.env;
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) throw new Error('WhatsApp Cloud API credentials are not configured; message not sent.');
  const to = String(row.phone || '').replace(/\D/g, '');
  if (!to) throw new Error('Customer phone number is missing.');
  const response = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method:'POST', headers:{'Authorization':`Bearer ${WHATSAPP_TOKEN}`,'Content-Type':'application/json'},
    body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to,type:'text',text:{preview_url:false,body:row.message}})
  });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error?.message || `WhatsApp API HTTP ${response.status}`);
  return data.messages?.[0]?.id || null;
}

await initDb();
const client = await pool.connect();
let processed = 0;
try {
  await client.query('BEGIN');
  const due = await client.query(`SELECT * FROM agent_followups WHERE status='scheduled' AND scheduled_at <= NOW() ORDER BY scheduled_at FOR UPDATE SKIP LOCKED LIMIT 50`);
  for (const row of due.rows) {
    await client.query(`UPDATE agent_followups SET status='processing', attempts=attempts+1, updated_at=NOW() WHERE id=$1`, [row.id]);
    try {
      if (!row.consent_confirmed) throw new Error('Consent is not confirmed.');
      if (row.channel !== 'whatsapp') throw new Error(`Channel ${row.channel} is queued but its provider adapter is not configured. No message sent.`);
      const providerId = await sendWhatsApp(row);
      await client.query(`UPDATE agent_followups SET status='sent', provider_message_id=$2, sent_at=NOW(), last_error=NULL, updated_at=NOW() WHERE id=$1`, [row.id, providerId]);
      processed++;
    } catch (err) {
      await client.query(`UPDATE agent_followups SET status='failed', last_error=$2, updated_at=NOW() WHERE id=$1`, [row.id, String(err.message).slice(0,1000)]);
      console.error(`Follow-up ${row.id} failed: ${err.message}`);
    }
  }
  await client.query('COMMIT');
  console.log(`Worker complete. Successfully sent: ${processed}; checked: ${due.rowCount}.`);
} catch (err) {
  await client.query('ROLLBACK');
  console.error(err);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
