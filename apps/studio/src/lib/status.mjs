// 三轴状态派生（设计 §4.3）：内容生命周期、编辑保存、交付状态各自独立。
// 状态必须可证明：只有拿到明确证据才显示完成，publicId 仅表示已写入公开目录，
// 不表示已推送或已上线。此模块不渲染，便于单元测试与多视图复用。

export function lifecycleAxis(doc) {
  const status = doc?.status;
  if (status === "ready") return { id: "ready", label: "就绪", tone: "ready" };
  if (status === "archived") return { id: "archived", label: "已归档", tone: "muted" };
  return { id: "draft", label: "草稿", tone: "draft" };
}

/**
 * 交付轴：只按可核对的证据推进，不把 publicId 当成已上线。
 * @param {object} doc
 * @param {{ synced?: boolean; verified?: boolean; manual?: boolean }} evidence
 */
export function deliveryAxis(doc, evidence = {}) {
  if (!doc?.metadata?.publicId) {
    const manual = evidence.manual
      ? { id: "manual", label: "待人工核验", tone: "warning" }
      : { id: "none", label: "未交付", tone: "muted" };
    return manual;
  }
  if (evidence.verified)
    return { id: "verified", label: "已核验上线", tone: "success" };
  if (evidence.synced)
    return { id: "synced", label: "已推送，待核验", tone: "warning" };
  return { id: "exported", label: "已写公开目录", tone: "info" };
}

/**
 * 编辑保存轴：由调用方传入的实时会话状态派生。
 * @param {{ dirty?: boolean; saving?: boolean; saved?: boolean; conflict?: boolean; offline?: boolean; recovered?: boolean }} session
 */
export function saveAxis(session = {}) {
  if (session.conflict)
    return { id: "conflict", label: "版本冲突", tone: "danger" };
  if (session.offline)
    return { id: "offline", label: "连接中断", tone: "danger" };
  if (session.saving)
    return { id: "saving", label: "正在保存", tone: "warning" };
  if (session.recovered)
    return { id: "recovered", label: "恢复副本已保存", tone: "warning" };
  if (session.dirty)
    return { id: "dirty", label: "有未保存修改", tone: "warning" };
  return { id: "saved", label: "已保存", tone: "success" };
}

/** 列表与详情使用的一句话汇总，三条轴同时成立且互不替代。 */
export function statusSummary(doc, evidence = {}, session = {}) {
  const life = lifecycleAxis(doc);
  const save = saveAxis(session);
  const delivery = deliveryAxis(doc, evidence);
  return `${life.label} · ${save.label}${doc?.version ? ` v${doc.version}` : ""} · ${delivery.label}`;
}
