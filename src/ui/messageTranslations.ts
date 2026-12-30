const settingsError = "Unable to save settings in this browser";
const migrationWarning = "Token migration is incomplete; save the replacement token again to resume.";
const migrationMessage = "Token 迁移尚未完成，请再次保存新 Token 以继续。";

const messages: Record<string, string> = {
  // Loading, sync and connection status
  "Loading…": "正在加载…",
  "Connecting…": "正在连接…",
  "Local only": "仅保存在本地",
  Synced: "已同步",
  "Checking remote…": "正在检查远程快照…",
  "Creating remote snapshot…": "正在创建远程快照…",
  "Remote not configured": "未配置远程同步",
  "Uploading…": "正在上传…",
  "Uploaded to remote": "已上传到远程 Gist",
  "Waiting for local edits to finish": "正在等待本地编辑完成",
  "New local changes are waiting to upload": "有新的本地更改待上传",
  "Restoring bookmarks…": "正在恢复书签…",
  "Restored remote snapshot": "已恢复远程快照",
  "Chrome bookmarks imported": "已导入 Chrome 书签",
  "Local and remote match": "本地与远程一致",
  "No remote snapshot found": "未找到远程快照",
  "Invalid language setting": "语言设置无效",
  "Not a Firstlight Gist": "这不是 Firstlight Gist",
  "Language sync was not confirmed": "无法确认语言设置是否已同步",
  "No Firstlight Gist found": "未找到 Firstlight Gist",
  "Connect a GitHub token to read your snapshot": "请使用 GitHub Token 连接以读取快照",
  Disconnected: "已断开连接",
  "Cached snapshot / read only": "缓存快照（只读）",
  "Remote snapshot / read only": "远程快照（只读）",
  "Refresh paused after a failed request": "请求失败，已暂停刷新",
  "Connected, but the connection could not be saved locally": "已连接，但无法在本地保存连接信息",
  "Connected, but the snapshot could not be cached on this device": "已连接，但无法在此设备上缓存快照",
  "Unable to clear the previous connection from this browser": "无法清除此浏览器中原有的连接信息",
  "The saved connection was interrupted. Save your token again.": "已保存的连接中断，请重新保存 Token。",
  "Remote auth failed. Check your GitHub token": "远程验证失败，请检查 GitHub Token",
  "Enter a GitHub token first": "请先输入 GitHub Token",
  "Invalid GitHub token": "GitHub Token 无效",
  "Token migration is incomplete. Save the replacement token again to resume.": migrationMessage,
  [migrationWarning]: migrationMessage,
  "Token migration is incomplete. Save the same replacement token to resume before changing connections.":
    "Token 迁移尚未完成，请再次保存同一个新 Token，完成迁移后再切换连接。",
  "Token migration is only allowed for your own Gist": "只能为自己的 Gist 迁移 Token",

  // Comparison and restore
  "LOADING DIFF…": "正在加载对比视图…",
  "GENERATING LOCAL DIFF…": "正在生成本地对比结果…",
  "Unable to prepare comparison": "无法生成对比结果",
  "Large snapshot — summary preview. Download originals to review the full changes.": "快照较大，仅显示摘要。请下载原始快照以查看全部更改。",
  "Large snapshot: summary only. Download both originals to review all content before choosing.":
    "快照较大，仅显示摘要。请先下载两份原始快照，查看完整内容后再选择。",
  "Local and remote differ. Choose a snapshot.": "本地与远程不一致，请选择要使用的快照。",
  "Remote changed. Choose a snapshot.": "远程数据已更改，请选择要使用的快照。",
  "Choose the local or remote snapshot": "请选择本地或远程快照",
  "Local data changed. Review the updated comparison.": "本地数据已更改，请查看最新对比结果。",
  "Local or remote data changed. Review the updated comparison.": "本地或远程数据已更改，请查看最新对比结果。",
  "The comparison changed. Review the latest diff before choosing a snapshot.": "对比结果已更新，请查看最新差异后再选择快照。",
  "The comparison is out of date. Review the latest diff before overwriting remote data.": "对比结果已过期，请查看最新差异后再覆盖远程数据。",
  "Local data changed since the comparison. Review the latest diff before overwriting remote data.": "对比后本地数据已更改，请查看最新差异后再覆盖远程数据。",
  "The Gist connection changed. Compare local and remote data again.": "Gist 连接已更改，请重新对比本地与远程数据。",
  "The comparison is out of date. Review the latest diff before restoring.": "对比结果已过期，请查看最新差异后再恢复。",
  "Cannot establish a sync baseline for different local and remote snapshots": "本地与远程快照不一致，无法建立同步基线",
  "Invalid stored diff metadata": "已保存的对比元数据无效",
  "Unable to upload the local snapshot": "无法上传本地快照",
  "Unable to restore the remote snapshot": "无法恢复远程快照",
  "Remote verification failed after upload": "上传后远程校验失败",
  "Restored bookmarks failed verification": "恢复后的书签未通过校验",
  "Chrome returned multiple bookmarks bars. Firstlight will not guess which one to replace.":
    "Chrome 返回了多个书签栏。为避免误操作，Firstlight 不会替换任何书签栏。",
  "Unable to locate an editable Chrome bookmarks bar": "找不到可编辑的 Chrome 书签栏",
  "An interrupted restore must be rolled back before remote sync can continue.": "上次恢复中断，请先回滚再继续远程同步。",
  "Interrupted restore journal is invalid. Automatic sync was disabled.": "中断的恢复操作日志无效，已停用自动同步。",
  "An interrupted restore was rolled back to the previous local snapshot.": "上次恢复中断，已回滚到之前的本地快照。",
  "Wait for the current restore to finish before editing.": "请等待当前恢复完成后再编辑。",
  "Another operation is still running": "另一项操作尚未完成",

  // Local settings, Notes and extension storage
  "Stored settings were invalid and were reset to safe defaults": "已保存的设置无效，已重置为安全的默认值",
  "Settings were reset to safe defaults.": "设置已重置为安全的默认值。",
  "Some stored settings were invalid and were repaired": "已修复部分无效的本地设置",
  "Unsupported settings fields were repaired; valid settings were kept.": "已修复不支持的设置项，保留了有效设置。",
  "Unable to save settings": "无法保存设置",
  [settingsError]: "无法在此浏览器中保存设置",
  "Unable to save Notes preferences in this browser.": "无法在此浏览器中保存笔记偏好设置。",
  "Unable to clear Notes preferences in this browser.": "无法清除此浏览器中的笔记偏好设置。",
  "Unable to save notes": "无法保存笔记",
  "Wait for Notes to finish loading or restoring.": "请等待笔记加载或恢复完成。",
  "The pending Notes draft could not be read and was left unchanged.": "无法读取待保存的笔记草稿，草稿已原样保留。",
  "Unable to back up pending Notes. Keep this tab open until saving succeeds.": "无法备份待保存的笔记。保存成功前请勿关闭此标签页。",
  "Notes have not been saved or backed up. Keep this tab open until saving succeeds.": "笔记尚未保存或备份。保存成功前请勿关闭此标签页。",
  "Unable to clear the pending Notes draft. Remote restore was not started.": "无法清除待保存的笔记草稿，未开始恢复远程快照。",
  "Saved locally. Bookmarks and Notes together exceed the 10 MiB upload limit; reduce their size before syncing.":
    "已保存到本地。书签和笔记的总大小超过 10 MiB 上传上限，请精简后再同步。",
  "The extension service returned no state": "扩展服务未返回状态",
  "Unable to persist extension state": "无法保存扩展状态",
  "Extension request must be an object with a type.": "扩展请求必须是包含 type 字段的对象。",
  "Unsupported extension request": "不支持此扩展请求",
  "Unsupported message sender": "不支持此消息来源",
  "Unknown error": "未知错误",
  "Operation failed": "操作失败",
  "Read failed": "读取失败",

  // GitHub transport and Gist validation
  "GitHub response exceeds the supported download size": "GitHub 响应超出下载大小上限",
  "GitHub request timed out": "GitHub 请求超时",
  "GitHub request was interrupted by Chrome. Please retry.": "Chrome 中断了 GitHub 请求，请重试。",
  "GitHub request failed because of a network error": "网络错误，GitHub 请求失败",
  "GitHub token contains unsupported characters. Paste the token only, without labels or punctuation.":
    "GitHub Token 包含不支持的字符。请只粘贴 Token，不要附带标签或标点。",
  "GitHub returned invalid Gist metadata": "GitHub 返回的 Gist 元数据无效",
  "GitHub returned an invalid Gist link": "GitHub 返回的 Gist 链接无效",
  "GitHub returned an unsupported Gist link": "不支持 GitHub 返回的 Gist 链接",
  "GitHub returned invalid Gist file metadata": "GitHub 返回的 Gist 文件元数据无效",
  "GitHub returned invalid JSON": "GitHub 返回的 JSON 无效",
  "GitHub did not return a response": "GitHub 未响应",
  "Firstlight refuses to sync with a public Gist. Create or select a secret Gist instead.": "Firstlight 不会与公开 Gist 同步。请创建或选择私密 Gist。",
  "GitHub returned an unsupported snapshot URL": "不支持 GitHub 返回的快照网址",
  "GitHub did not return the complete snapshot": "GitHub 未返回完整快照",
  "GitHub returned an invalid Gist list": "GitHub 返回的 Gist 列表无效",
  "firstlight.json is missing from the Gist": "Gist 中缺少 firstlight.json",
  "GitHub did not return a complete snapshot URL": "GitHub 未返回完整快照的下载地址",
  "GitHub may have received the create request, but Firstlight could not confirm the result. The POST was not repeated to avoid creating a duplicate Gist; retry from the app so discovery can run again.":
    "GitHub 可能已收到创建请求，但 Firstlight 无法确认结果。为避免重复创建 Gist，未重发请求。请在应用中重试，重新查找 Gist。",
  "GitHub stored a different Firstlight snapshot than the one that was uploaded": "GitHub 保存的 Firstlight 快照与上传的快照不一致",

  // Snapshot and Notes validation
  "Unable to decrypt Notes. Use the same Gist token that encrypted them; the file may also be damaged.":
    "无法解密笔记。请使用加密时的同一个 Gist Token；文件也可能已损坏。",
  "Unsupported Notes format. Update all clients to the current Notes encryption format.": "不支持此笔记格式。请将所有客户端更新到支持当前笔记加密格式的版本。",
  "Invalid Notes envelope Base64 or length": "笔记加密数据的 Base64 编码或长度无效",
  "Invalid Notes envelope length or encoding": "笔记加密数据的长度或编码无效",
  "Decompressed Notes exceed the 10 MiB business snapshot limit": "解压后的笔记超出 10 MiB 快照上限",
  "Encoded Notes exceed the 10 MiB transfer limit": "编码后的笔记超出 10 MiB 传输上限",
  "Encoded firstlight.json exceeds the 10 MiB transfer limit": "编码后的 firstlight.json 超出 10 MiB 传输上限",
  "Unsupported or invalid Notes envelope format, version or algorithms": "笔记加密数据的格式、版本或算法无效或不受支持",
  "Invalid Notes metadata list": "笔记元数据列表无效",
  "Invalid Notes metadata fields": "笔记元数据字段无效",
  "Decrypted Notes are not valid UTF-8 JSON": "解密后的笔记不是有效的 UTF-8 JSON",
  "Decrypted Notes content list does not match the metadata": "解密后的笔记正文列表与元数据不符",
  "Invalid notes list": "笔记列表无效",
  "The remote snapshot is not a JSON object": "远程快照不是 JSON 对象",
  "Unsupported snapshot version": "不支持此快照版本",
  "Settings were created by a newer Firstlight version": "这些设置来自更高版本的 Firstlight",
  "Unsupported settings version": "不支持此设置版本",
  "Snapshot timestamp must use the +08:00 offset": "快照时间戳必须使用 +08:00 时区偏移量",
  "Invalid snapshot config": "快照配置无效",
  "Invalid bookmark open target": "书签打开方式无效",
  "Invalid background settings": "背景设置无效",
  "Invalid solid background color": "纯色背景颜色无效",
  "Invalid gradient settings": "渐变设置无效",
  "Invalid dynamic background effect": "动态背景效果无效",
  "Invalid dynamic background speed": "动态背景速度无效",
  "Invalid dynamic effect profiles": "动态效果配置列表无效",
  "Invalid dynamic effect profile id": "动态效果配置 ID 无效",
  "Invalid dynamic effect profile": "动态效果配置无效",
  "Invalid dynamic effect profile colors or angle": "动态效果配置中的颜色或角度无效",
  "Invalid dynamic effect profile speed": "动态效果配置中的速度无效",
  "Invalid foreground settings": "前景设置无效",
  "Invalid home grid settings": "主页网格设置无效",
  "Clock position is invalid": "时钟位置无效",
  "Feature settings contain unsupported fields": "功能设置包含不支持的字段",
  "Theme color is missing or invalid": "主题色缺失或无效",
  "Feature settings are invalid": "功能设置无效",
  "Invalid bookmark tree": "书签树无效",
  "Bookmark nesting exceeds 64 levels": "书签嵌套超过 64 层",
  "Invalid bookmark node": "书签节点无效",
  "Bookmark title is invalid or too long": "书签标题无效或过长",
  "A bookmark node must be a link or a folder": "书签节点必须是链接或文件夹",
  "Bookmark count exceeds 100000": "书签数量超过 100000 个",
  "A bookmark URL exceeds the platform transfer limit": "书签网址超出平台传输上限",
  "Folder count exceeds 100000": "文件夹数量超过 100000 个",
  "Business snapshot exceeds the 10 MiB limit before Notes compression": "压缩笔记前，快照大小已超过 10 MiB 上限",
  "firstlight.json exceeds the 10 MiB GitHub Gist limit": "firstlight.json 超出 GitHub Gist 的 10 MiB 上限",
  "firstlight.json is not valid JSON": "firstlight.json 不是有效的 JSON 文件",

  // Bookmark viewer and page status
  "Open Firstlight directly in its own tab.": "请在单独的标签页中直接打开 Firstlight。",
  "NO RESULTS": "未找到结果",
  "FIRST 80 MATCHES — REFINE YOUR SEARCH": "仅显示前 80 条结果，请缩小搜索范围",
  "BOOKMARK BAR IS EMPTY": "书签栏为空",
  "Loading data bookmark...": "正在加载数据书签…",
  "Unable to open data bookmark storage.": "无法打开数据书签存储空间。",
  "Data bookmark storage failed.": "数据书签存储失败。",
  "Data bookmark storage was aborted.": "数据书签存储操作已中止。",
  "Only data URLs can be staged for the data bookmark viewer.": "数据书签查看器只能暂存 data: 网址。",
  "Unable to read the data bookmark.": "无法读取数据书签。",
  "Unable to open the data bookmark": "无法打开数据书签",
  "Unable to open the data bookmark.": "无法打开数据书签。",
  "Data bookmark viewer markup is incomplete.": "数据书签查看器的页面结构不完整。",
  "Open this bookmark directly in its own tab.": "请在单独的标签页中直接打开此书签。",
  "This data bookmark link is incomplete.": "此数据书签链接不完整。",
  "The data bookmark could not be loaded. Open it again from Firstlight.": "无法加载数据书签。请从 Firstlight 重新打开。",
  "The data bookmark did not start. Open it again from Firstlight.": "数据书签未能启动。请从 Firstlight 重新打开。",
  "The bookmark launcher requires an opaque-origin sandbox.": "书签启动器需要使用不透明源沙箱。",
  "Unable to decode data URL": "无法解码 data: 网址",
  "Unable to initialize WebGL.": "无法初始化 WebGL。",
  "Unable to initialize WebGL render texture formats.": "无法初始化 WebGL 渲染纹理格式。",
  "Fluid texture allocation failed.": "无法分配流体纹理。",
  "Fluid framebuffer allocation failed.": "无法分配流体帧缓冲区。",
  "Fluid framebuffer is incomplete.": "流体帧缓冲区不完整。"
};

const noteErrors = new Map([
  ["Invalid note item", "笔记无效"],
  ["Note contains unsupported fields", "笔记包含不支持的字段"],
  ["Note id is invalid", "笔记 ID 无效"],
  ["Duplicate note id", "笔记 ID 重复"],
  ["Note name is invalid", "笔记标题无效"],
  ["Note content is invalid", "笔记内容无效"],
  ["Note createtime is invalid", "笔记创建时间无效"],
  ["Note updatetime is invalid", "笔记修改时间无效"]
]);

const componentNames = new Map([
  ["Notes", "笔记"],
  ["Background", "背景"],
  ["Snapshot comparison", "快照对比"]
]);

const nestedErrors = [
  ["Restore did not start: ", "恢复未开始："],
  ["Restore failed and was rolled back: ", "恢复失败，已回滚："],
  ["Stored Notes are invalid and were left unchanged: ", "已保存的笔记无效，已原样保留："],
  ["Unable to load the saved comparison: ", "无法加载已保存的对比结果："],
  ["Bookmark change was not saved: ", "书签更改未保存："]
];

function sentence(text: string): string {
  return !text || /[。！？.!?]$/u.test(text) ? text : `${text}。`;
}

function translate(text: string, depth: number): string {
  if (Object.hasOwn(messages, text)) return messages[text];
  // Only unpack known message templates. The server or browser can supply arbitrary error details.
  if (depth >= 6) return text;
  const nested = (detail: string) => translate(detail, depth + 1);

  if (text.startsWith("Invalid extension request: ")) return `扩展请求无效：${text.slice("Invalid extension request: ".length)}`;
  if (text.startsWith("Unsupported parameter kind: ")) return `不支持的参数类型：${text.slice("Unsupported parameter kind: ".length)}`;

  const note = /^(.+) at index (\d+)$/u.exec(text);
  if (note && noteErrors.has(note[1])) return `${noteErrors.get(note[1])}（索引 ${note[2]}）`;
  const http = /^(GitHub request failed|Failed to read the complete snapshot) \((\d+)\)$/u.exec(text);
  if (http) return `${http[1] === "GitHub request failed" ? "GitHub 请求失败" : "无法读取完整快照"}（${http[2]}）`;

  const repair =
    /^(Some stored settings were invalid and were repaired|Unsupported settings fields were repaired; valid settings were kept\.) \(([^()]*)\)$/u.exec(text);
  if (repair) return `${messages[repair[1]].replace(/。$/u, "")}（${repair[2]}）`;

  const boundary = /^(.+) could not be displayed\. (Unsaved edits may not have been saved\.|Reload to try again; unsaved edits may be lost\.)$/u.exec(text);
  if (boundary) {
    const name = componentNames.get(boundary[1]) ?? ` ${boundary[1]}`;
    return `无法显示${name}。${boundary[2].startsWith("Reload") ? "请重新加载后再试，未保存的更改可能会丢失。" : "最近的更改可能未保存。"}`;
  }

  if (text.endsWith(`\n${settingsError}`)) return `${nested(text.slice(0, -settingsError.length - 1))}\n${messages[settingsError]}`;
  if (text.endsWith(` ${migrationWarning}`)) return `${sentence(nested(text.slice(0, -migrationWarning.length - 1)))}${migrationMessage}`;

  const notification = /^(.+?)\. Unable to save the notification: (.*)$/su.exec(text);
  if (notification) return `${sentence(nested(notification[1]))}无法保存通知：${nested(notification[2])}`;
  const rollback = /^Restore failed: (.*?)\. Rollback also failed: (.*)$/su.exec(text);
  if (rollback) return `恢复失败：${sentence(nested(rollback[1]))}回滚也失败：${nested(rollback[2])}`;
  const interrupted = /^Interrupted restore rollback failed: (.*)\. Automatic sync was disabled\.$/su.exec(text);
  if (interrupted) return `中断的恢复操作回滚失败：${sentence(nested(interrupted[1]))}已停用自动同步。`;
  for (const [prefix, translated] of nestedErrors) {
    if (text.startsWith(prefix)) return translated + nested(text.slice(prefix.length));
  }

  // The extension can append a second error when sending its response fails.
  const separator = text.lastIndexOf("; ");
  if (separator > 0) {
    const first = text.slice(0, separator);
    const translated = nested(first);
    if (translated !== first) return `${translated}；${nested(text.slice(separator + 2))}`;
  }
  return text;
}

export function localizeMessage(language: "zh" | "en", text: string): string {
  return language === "zh" ? translate(text, 0) : text;
}
