export type AuthMechanism = '' | 'DEFAULT' | 'MONGODB-X509' | 'MONGODB-AWS' | 'GSSAPI' | 'PLAIN';

export const COLOR_TAGS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'] as const;
export type ColorTag = (typeof COLOR_TAGS)[number];

export function isColorTag(value: unknown): value is ColorTag {
  return typeof value === 'string' && (COLOR_TAGS as readonly string[]).includes(value);
}

export interface ConnectionInput {
  id?: string;
  name: string;
  host: string;
  port: number;
  defaultDatabase: string;
  username: string;
  password: string;
  authMechanism: AuthMechanism;
  authSource: string;
  authMechanismProperties: string;
  extraOptions: string;
  color?: ColorTag;
  /**
   * When `password` is empty, reuse the saved password of this connection id.
   * The renderer never receives saved passwords, so editing, duplicating and
   * testing an existing connection refer to its password by id instead.
   */
  passwordFrom?: string;
}

export interface ConnectionConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  defaultDatabase: string;
  username: string;
  password: string;
  authMechanism: AuthMechanism;
  authSource: string;
  authMechanismProperties: string;
  extraOptions: string;
  color?: ColorTag;
  /**
   * Set on connections sent to the renderer, whose `password` is always ''.
   * True when a password is saved for the connection.
   */
  hasPassword?: boolean;
  createdAt: number;
  updatedAt: number;
  lastConnectedAt: number | null;
}

export type ThemeSetting = 'light' | 'dark' | 'system';
export type AccentSetting =
  | 'blue'
  | 'purple'
  | 'pink'
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'graphite';
export type UiFontSetting = 'system' | 'serif' | 'mono';
export type CodeFontSetting = 'system-mono' | 'menlo' | 'consolas' | 'courier';

export interface AppSettings {
  theme: ThemeSetting;
  accent: AccentSetting;
  uiFont: UiFontSetting;
  codeFont: CodeFontSetting;
  uiFontSize: number;
  tableFontSize: number;
  editorFontSize: number;
  maxTimeMs: number;
  defaultLimit: number;
  mongodumpPath: string;
  mongorestorePath: string;
  mongoshPath: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  accent: 'blue',
  uiFont: 'system',
  codeFont: 'system-mono',
  uiFontSize: 13,
  tableFontSize: 12,
  editorFontSize: 13,
  maxTimeMs: 30000,
  defaultLimit: 50,
  mongodumpPath: '',
  mongorestorePath: '',
  mongoshPath: ''
};
export const SCHEMA_SAMPLE_SIZE = 50;

export interface SchemaField {
  path: string;
  type: string;
}

export interface QueryInput {
  text: string;
  skip: string;
  limit: string;
}

export type TabKind =
  | 'workspace'
  | 'indexes'
  | 'shell'
  | 'import'
  | 'export'
  | 'database-backup'
  | 'database-restore';
