export const join = (...args) => args.join('/');
export const dirname = () => '';
export const extname = () => '';
export const resolve = () => '';
export const basename = () => '';
export const stat = async () => {};
export const open = async () => {};
export const readFileSync = () => '';
export const writeFileSync = () => {};
export const existsSync = () => false;
export const readdirSync = () => [];
export const statSync = () => {};
export const spawn = () => ({ on: () => {}, stdout: { on: () => {} }, stderr: { on: () => {} } });
export const exec = () => {};
export const createInterface = () => ({ on: () => {}, close: () => {} });
export const cwd = () => '/';
export const realpathSync = () => '';
export const appendFileSync = () => {};
export const mkdirSync = () => {};
export const execSync = () => {};
export const createWriteStream = () => ({ on: () => {}, write: () => {}, end: () => {} });
export default {
  join, dirname, extname, resolve, basename,
  stat, open, readFileSync, writeFileSync, existsSync, readdirSync, statSync,
  spawn, exec, createInterface, cwd, realpathSync, appendFileSync, mkdirSync, execSync, createWriteStream
};
