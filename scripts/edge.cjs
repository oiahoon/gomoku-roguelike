'use strict';
// Build one self-contained Deno script with the same rules the player uses.
// Run "node scripts/edge.cjs" before deploying via the Supabase CLI.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'..');
const build = () => '// @ts-nocheck\n'+['arts.js','spirit.js','omens.js','paths.js','schools.js','engine.js','festival.js','replay.js','supabase/functions/ranking/handler.js']
  .map(f=>fs.readFileSync(path.join(root,f),'utf8')
    .replace(/^if \(typeof module !== .*$/gm,'')
    .replace(/typeof (Arts|Spirit|Omens|Paths|Schools|Festival) !== 'undefined' \? \1 : require\('.*?'\)/g,'$1')
    .replace("typeof Game !== 'undefined' ? Game : require('./engine.js')",'Game')).join('\n');
module.exports = build;
if (require.main===module) fs.writeFileSync(path.join(root,'supabase/functions/ranking/index.ts'),build());
