"""Bundle the channel manager with the same close and recovery code as the tutorial."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
source = root / 'examples/tutorials/close-channel'
shared = root / 'components/tutorials'
files = {relative: source / relative for relative in [
    'README.md', 'package.json', 'next.config.mjs', 'tsconfig.json', 'profiles.test.mjs',
    'app/page.tsx', 'app/layout.tsx', 'app/globals.css', 'app/icon.svg', 'lib/profiles.ts',
]}
for module in [
    'browser-node-session.ts', 'fiber-routing-runtime.ts', 'fiber-testnet-runtime.ts',
    'use-channel-close.ts', 'channel-state.ts', 'channel-recovery.ts', 'channel-recovery.test.mjs',
    'copy-icon-button.tsx', 'copy-icon-button.module.css',
]:
    files[f'lib/{module}'] = shared / module

output = root / 'public/downloads/fiber-close-channel.zip'
with ZipFile(output, 'w') as archive:
    for relative, path in sorted(files.items()):
        text = path.read_text().replace('../../../../components/tutorials/', '../lib/')
        info = ZipInfo(f'close-channel/{relative}', date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        archive.writestr(info, text)
print(f'Packaged {output.relative_to(root)}')
