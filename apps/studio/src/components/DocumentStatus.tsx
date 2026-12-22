import {
  lifecycleAxis,
  deliveryAxis,
  saveAxis,
  type StatusAxis,
} from "../lib/status.mjs";

type Doc = {
  status?: string;
  version?: number;
  metadata?: { publicId?: string };
};

/**
 * 三轴状态展示（设计 §4.3）：生命周期 / 编辑保存 / 交付各自独立。
 * 列表默认紧凑显示；展开时给出三轴说明，避免把状态压成一个互斥徽标。
 */
export function StatusAxes({
  doc,
  session,
  evidence,
  compact = false,
  axes: selected,
}: {
  doc: Doc | null;
  session?: Parameters<typeof saveAxis>[0];
  evidence?: Parameters<typeof deliveryAxis>[1];
  compact?: boolean;
  axes?: ("lifecycle" | "save" | "delivery")[];
}) {
  const all: { key: "lifecycle" | "save" | "delivery"; name: string; axis: StatusAxis }[] = [
    { key: "lifecycle", name: "内容", axis: lifecycleAxis(doc) },
    { key: "save", name: "保存", axis: saveAxis(session) },
    { key: "delivery", name: "交付", axis: deliveryAxis(doc, evidence) },
  ];
  const axes = selected ? all.filter((item) => selected.includes(item.key)) : all;
  return (
    <span className={"status-axes" + (compact ? " is-compact" : "")}>
      {axes.map(({ key, name, axis }) => (
        <span
          className={"status-axis tone-" + axis.tone}
          key={key}
          title={`${name}：${axis.label}`}
        >
          {!compact && <span className="status-axis-name">{name}</span>}
          <span className="status-dot" />
          <span className="status-axis-label">{axis.label}</span>
        </span>
      ))}
    </span>
  );
}

/** 列表行内保留原有 kind-badge 结构，交付状态改为独立、可证明的标签。 */
export function DeliveryBadge({
  doc,
  evidence,
}: {
  doc: Doc | null;
  evidence?: Parameters<typeof deliveryAxis>[1];
}) {
  const axis = deliveryAxis(doc, evidence);
  return (
    <span className={"delivery-badge tone-" + axis.tone} title="交付状态">
      {axis.label}
    </span>
  );
}
