// Editor-ын нууц түлхүүр (D109) — мэдрэгчийн editor (D109) ба өгөгдөл бичигч (D112) хоёулаа ашиглана.
// Зөвхөн энэ tab-ийн session-д (localStorage биш — хөтөч хаахад устна).

export const EDITOR_TOKEN_STORAGE_KEY = 'aeris.editorToken';

export function readEditorToken(): string {
  try {
    return sessionStorage.getItem(EDITOR_TOKEN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function writeEditorToken(value: string): void {
  try {
    if (value === '') sessionStorage.removeItem(EDITOR_TOKEN_STORAGE_KEY);
    else sessionStorage.setItem(EDITOR_TOKEN_STORAGE_KEY, value);
  } catch {
    // Хувийн горимд storage хаалттай байж болно — түлхүүр зөвхөн санах ойд үлдэнэ
  }
}
