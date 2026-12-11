const isCompanion = (f) => /[\\/]companion[\\/]/.test(f);
const isVendorRust = (f) => /[\\/]src-tauri[\\/]vendor[\\/]/i.test(f);
const isSrcTauriRust = (f) =>
  /\.rs$/i.test(f) && /[\\/]src-tauri[\\/]/i.test(f) && !isVendorRust(f);

const manifest = "src-tauri/Cargo.toml";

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
  "src-tauri/**/*.rs": (files) => {
    if (!files.some(isSrcTauriRust)) return [];
    return [
      `cargo fmt --manifest-path ${manifest} --check`,
      `cargo clippy --manifest-path ${manifest} --locked --all-targets -- -D warnings`,
    ];
  },
};