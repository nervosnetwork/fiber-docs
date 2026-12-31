"""Build the two demo ZIPs without bundling the docs site or its lesson UI."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
examples = root / 'examples/tutorials'
shared = root / 'components/tutorials'
modules = [
    'browser-node-session.ts', 'fiber-routing-runtime.ts', 'fiber-testnet-runtime.ts',
    'lesson-payments.ts', 'multi-hop-progress.ts', 'use-direct-payment.ts', 'use-held-payment.ts',
]

for name, rule in [('hold-invoice', 'booking'), ('verified-result-payment', 'task')]:
    source = examples / name
    output = root / 'public/downloads' / f'fiber-{name}.zip'
    files = {f'lib/{module}': shared / module for module in modules}
    files['lib/demo.tsx'] = examples / 'held-payment-kit/demo.tsx'
    for relative in ['README.md', 'package.json', 'next.config.mjs', 'tsconfig.json',
                     'app/page.tsx', 'app/layout.tsx', 'app/globals.css', f'lib/{rule}.ts', 'payment.test.mjs']:
        files[relative] = source / relative

    with ZipFile(output, 'w') as archive:
        for relative, path in sorted(files.items()):
            lib = './' if relative.startswith('lib/') else './lib/'
            text = path.read_text().replace('../../../components/tutorials/', lib)
            text = text.replace('../../held-payment-kit/demo', '../lib/demo')
            info = ZipInfo(f'{name}/{relative}', date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, text)
    print(f'Packaged {output.relative_to(root)}')
