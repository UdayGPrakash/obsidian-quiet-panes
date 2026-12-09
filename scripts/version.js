// Run by `npm version <patch|minor|major>`: copy the new version into manifest.json and
// record the oldest Obsidian it supports in versions.json. Obsidian's updater reads both.
import fs from 'node:fs';

const version = process.env.npm_package_version ?? JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
manifest.version = version;
fs.writeFileSync('manifest.json', JSON.stringify(manifest, null, 2) + '\n');
const versions = JSON.parse(fs.readFileSync('versions.json', 'utf8'));
versions[version] = manifest.minAppVersion;
fs.writeFileSync('versions.json', JSON.stringify(versions, null, 2) + '\n');
console.log(`manifest.json and versions.json now say ${version} (Obsidian ${manifest.minAppVersion}+).`);
