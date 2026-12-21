import path from 'path';

/**
 * The folder the screenshot scripts write their images to, from the required `DOCS_ASSETS_DIR`
 * environment variable. The scripts fail before taking any screenshot when it is not set.
 */
export const DOCS_ASSETS_DIR = (() => {
  const dir = process.env.DOCS_ASSETS_DIR;
  if (!dir) {
    throw new Error(
      'Set DOCS_ASSETS_DIR to the folder the screenshots should be written to.',
    );
  }
  return path.resolve(dir);
})();
