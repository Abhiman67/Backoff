// Deterministic vector drawing, rasterized at build time into Apple's icon sizes.
const { createCanvas } = require('@napi-rs/canvas');
const { writeFile, mkdtemp, rm } = require('node:fs/promises');
const path = require('node:path');
const { tmpdir } = require('node:os');
async function icon() {
  const temp = await mkdtemp(path.join(tmpdir(), 'vidya-icon-'));
  try {
    const canvas = createCanvas(1024, 1024), c = canvas.getContext('2d');
    c.fillStyle = '#253d2a'; c.beginPath(); c.roundRect(64, 64, 896, 896, 202); c.fill();
    c.fillStyle = '#f7f2da'; c.beginPath(); c.moveTo(235, 345); c.quadraticCurveTo(375, 300, 512, 387); c.quadraticCurveTo(650, 300, 789, 345); c.lineTo(789, 700); c.quadraticCurveTo(650, 658, 512, 750); c.quadraticCurveTo(375, 658, 235, 700); c.closePath(); c.fill();
    c.strokeStyle = '#a9bb8c'; c.lineWidth = 12; c.beginPath(); c.moveTo(512, 390); c.lineTo(512, 710); c.stroke();
    c.strokeStyle = '#b5be9b'; c.lineWidth = 15; c.lineCap = 'round';
    for (const x of [291, 575]) for (const y of [440, 505, 570]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + 154, y); c.stroke(); }
    c.fillStyle = '#ed9b53'; c.beginPath(); c.moveTo(512, 172); c.lineTo(535, 230); c.lineTo(596, 253); c.lineTo(535, 276); c.lineTo(512, 334); c.lineTo(489, 276); c.lineTo(428, 253); c.lineTo(489, 230); c.closePath(); c.fill();
    const chunks = [];
    for (const [type, size] of [['icp4', 16], ['icp5', 32], ['icp6', 64], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024]]) {
      const image = createCanvas(size, size); image.getContext('2d').drawImage(canvas, 0, 0, size, size);
      const png = image.toBuffer('image/png'), header = Buffer.alloc(8); header.write(type); header.writeUInt32BE(png.length + 8, 4); chunks.push(header, png);
    }
    const header = Buffer.alloc(8); header.write('icns'); header.writeUInt32BE(8 + chunks.reduce((sum, bytes) => sum + bytes.length, 0), 4);
    await writeFile(path.join(__dirname, 'assets/AppIcon.icns'), Buffer.concat([header, ...chunks]));
    await writeFile(path.join(__dirname, 'assets/AppIcon.png'), canvas.toBuffer('image/png'));
  } finally { await rm(temp, { recursive: true, force: true }); }
}
if (require.main === module) icon().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { icon };
