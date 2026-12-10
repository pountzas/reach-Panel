const isCompanion = (f) => /[\\/]companion[\\/]/.test(f);

export default {
  "*.{ts,tsx}": (files) => {
    const root = files.filter((f) => !isCompanion(f));
    const commands = [];
    if (root.length > 0) {
      commands.push(
        `eslint --max-warnings 0 --no-warn-ignored ${root.map((f) => JSON.stringify(f)).join(" ")}`,
      );
    }
    if (files.some(isCompanion)) {
      commands.push("npm --prefix companion run lint");
    }
    return commands;
  },
};