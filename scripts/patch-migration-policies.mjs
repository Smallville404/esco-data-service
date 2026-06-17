import fs from 'fs';
import path from 'path';

const dir = path.join(process.cwd(), 'supabase', 'migrations');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql'));

for (const f of files) {
  const p = path.join(dir, f);
  let sql = fs.readFileSync(p, 'utf8');
  const re = /CREATE POLICY "([^"]+)"\s*\nON ([^\s]+)/g;
  const drops = [];
  let m;
  while ((m = re.exec(sql)) !== null) {
    const name = m[1];
    const table = m[2];
    const drop = `DROP POLICY IF EXISTS "${name}" ON ${table};`;
    if (!sql.includes(drop)) {
      drops.push({ drop, index: m.index });
    }
  }
  if (!drops.length) continue;
  for (let i = drops.length - 1; i >= 0; i--) {
    const { drop, index } = drops[i];
    sql = `${sql.slice(0, index)}${drop}\n\n${sql.slice(index)}`;
  }
  fs.writeFileSync(p, sql);
  console.log(`patched ${f}: ${drops.length} policy drop(s)`);
}
