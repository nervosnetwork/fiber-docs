// Keep the original keys so the SDK can reopen the same browser database.
const profiles = [
  { key: 'fiber-tutorial-profile-v1', name: 'Two-way channel', oneWay: false },
  { key: 'fiber-unidirectional-profile-v1', name: 'One-way channel', oneWay: true },
  { key: 'close-profile-v1', name: 'Earlier Close Channel starter', oneWay: true },
  { key: 'fiber-docs:wasm-quickstart-profile-v1', name: 'Local docs · Two-way channel', oneWay: false },
  { key: 'fiber-docs:unidirectional-channel-v1', name: 'Local docs · One-way channel', oneWay: true },
];

export function nodeChoices(storage: Pick<Storage, 'getItem'>) {
  const choices = profiles.map(profile => ({ ...profile, saved: storage.getItem(profile.key) !== null }));
  // Only offer new nodes for the two current starter projects.
  return [...choices.filter(item => item.saved), ...choices.slice(0, 2).filter(item => !item.saved)];
}

export type NodeChoice = ReturnType<typeof nodeChoices>[number];
