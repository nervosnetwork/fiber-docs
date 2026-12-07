"""Sync the cWBTC starter, its displayed source, and its downloadable archive."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json

root = Path(__file__).resolve().parent.parent
source = root / 'examples/tutorials/cwbtc-payment'
shared = {
    'lib/cwbtc.ts': root / 'components/tutorials/fiber-cwbtc-asset.ts',
    'lib/node-session.ts': root / 'components/tutorials/browser-node-session.ts',
    'lib/fiber-testnet-runtime.ts': root / 'components/tutorials/fiber-testnet-runtime.ts',
}
for relative, original in shared.items():
    (source / relative).write_bytes(original.read_bytes())

files = [('asset', 'lib/cwbtc.ts'), ('fiber', 'lib/fiber.ts'), ('payment', 'lib/payment.ts'),
         ('app', 'app/page.tsx'), ('session', 'lib/node-session.ts'),
         ('testnet-runtime', 'lib/fiber-testnet-runtime.ts')]
code_files = [{'id': ident, 'label': relative, 'language': 'tsx' if relative.endswith('.tsx') else 'typescript',
               'code': (source / relative).read_text()} for ident, relative in files]

def focus(ident, marker, lines):
    text = next(item['code'] for item in code_files if item['id'] == ident)
    start = next(index for index, line in enumerate(text.splitlines(), 1) if marker in line)
    return {'file': ident, 'start': start, 'end': min(start + lines, len(text.splitlines()))}

sections = {
    'asset': focus('asset', 'export const cwbtcTypeScript', 5),
    'fund': focus('fiber', 'export async function startFiber', 32),
    'channel': focus('payment', 'export async function ensureCwbtcChannel', 19),
    'payment': focus('payment', 'export async function sendCwbtc', 18),
    'react': focus('app', 'async function pay()', 13),
}
(root / 'components/tutorials/cwbtc-code.generated.json').write_text(
    json.dumps({'codeFiles': code_files, 'sectionCode': sections}, ensure_ascii=False, indent=2) + '\n')

output = root / 'public/downloads/fiber-cwbtc-payment.zip'
with ZipFile(output, 'w', compression=ZIP_DEFLATED) as archive:
    for path in sorted(source.rglob('*')):
        relative = path.relative_to(source)
        if not path.is_file() or any(part in {'node_modules', '.next', '.git'} for part in relative.parts) or path.name in {'next-env.d.ts', '.DS_Store'} or path.name.endswith('.tsbuildinfo'):
            continue
        info = ZipInfo(f'cwbtc-payment/{relative.as_posix()}', date_time=(2026, 12, 7, 0, 0, 0))
        info.compress_type = ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        archive.writestr(info, path.read_bytes())
print(f'Updated source snapshot and {output.relative_to(root)}')
