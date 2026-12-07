// A rebase or a hook that runs the tests sets `GIT_DIR`, which would point the git commands of a test at this repository.
for (const name of Object.keys(process.env)) {
  if (name.startsWith("GIT_")) delete process.env[name];
}
