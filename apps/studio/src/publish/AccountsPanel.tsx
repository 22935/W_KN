import { useState } from "react";
import { ExternalLink, Plus, Trash2, UserRound } from "lucide-react";
import { api, errorText } from "../api";
import type { Account, PlatformEntry } from "../types";
import { Button, Modal } from "../components/Shared";

// An account only stores a nickname; login happens in an isolated browser profile.
export default function AccountsPanel({
  platforms,
  accounts,
  notify,
  onChanged,
}: {
  platforms: PlatformEntry[];
  accounts: Account[];
  notify: (text: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<PlatformEntry["id"]>("csdn");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const nameOf = (id: string) =>
    platforms.find((entry) => entry.id === id)?.name || id;

  const add = async () => {
    if (!name.trim()) {
      setError("请填写账号备注名");
      return;
    }
    try {
      await api<Account>("/v1/accounts", "POST", {
        platform,
        name: name.trim(),
      });
      setOpen(false);
      setName("");
      setError("");
      notify("账号已添加，尚未登录");
      await onChanged();
    } catch (cause) {
      setError(errorText(cause));
    }
  };

  const login = async (account: Account) => {
    try {
      const result = await api<{ message: string }>(
        `/v1/accounts/${account.id}/login`,
        "POST",
        {},
      );
      notify(result.message);
    } catch (cause) {
      notify(errorText(cause));
    }
  };

  const remove = async (account: Account) => {
    if (!confirm(`移出账号「${account.name}」？浏览器会话目录仍保留在本机。`))
      return;
    try {
      const result = await api<{ message: string }>(
        `/v1/accounts/${account.id}`,
        "DELETE",
      );
      notify(result.message);
      await onChanged();
    } catch (cause) {
      notify(errorText(cause));
    }
  };

  return (
    <section className="panel publish-panel">
      <div className="section-heading">
        <h2>
          <UserRound size={19} /> 平台与账号
        </h2>
        <Button onClick={() => setOpen(true)} secondary>
          <Plus size={15} /> 添加账号
        </Button>
      </div>
      <p className="caption">
        添加账号仅保存备注，不代表已登录。登录在独立浏览器窗口中完成，同一平台可以添加多个账号。
      </p>
      {accounts.length ? (
        <ul className="account-list">
          {accounts.map((account) => (
            <li className="account-card" key={account.id}>
              <h3>{account.name}</h3>
              <p>{nameOf(account.platform)}</p>
              <div className="publish-row">
                <Button onClick={() => void login(account)} secondary>
                  <ExternalLink size={15} /> 打开登录窗口
                </Button>
                <Button onClick={() => void remove(account)} secondary>
                  <Trash2 size={15} /> 移出
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="caption">还没有账号。添加后在独立窗口完成平台登录。</p>
      )}
      <p className="publish-note">
        浏览器辅助填入属于实验能力，平台改版或登录限制可能需要人工接续。所有平台的最终提交与审核都在平台完成，工作台不会误报自动发布成功。
      </p>
      {open && (
        <Modal label="添加平台账号" onClose={() => setOpen(false)}>
          <div className="section-heading">
            <h2>添加平台账号</h2>
            <Button onClick={() => setOpen(false)} secondary>
              关闭
            </Button>
          </div>
          <div className="publish-field">
            <span>发布平台</span>
            <select
              value={platform}
              onChange={(event) =>
                setPlatform(event.target.value as PlatformEntry["id"])
              }
            >
              {platforms.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </div>
          <div className="publish-field">
            <span>账号备注名</span>
            <input
              value={name}
              maxLength={60}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
              placeholder="例如：CSDN 技术主号"
            />
          </div>
          {error && (
            <p className="inline-report" role="alert">
              {error}
            </p>
          )}
          <p className="caption">
            不需要在这里输入密码，登录将在隔离的浏览器窗口中完成。
          </p>
          <Button onClick={add}>添加账号</Button>
        </Modal>
      )}
    </section>
  );
}
