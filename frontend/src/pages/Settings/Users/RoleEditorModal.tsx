import React, { useEffect, useState } from 'react';
import { Checkbox, Divider, Form, Input, Modal, Space, Spin, Tag, Typography } from 'antd';
import { rbacApi, type ResourceDefinition } from '../../../api/rbac';
import { feedback } from '../../../utils/feedback';

const { Text } = Typography;

export interface RoleEditorTarget {
  name: string;
  desc?: string;
}

interface RoleEditorModalProps {
  open: boolean;
  scope: 'system' | 'project';
  editingRole: RoleEditorTarget | null;
  onCancel: () => void;
  onSuccess: () => void;
}

/**
 * 统一的「系统角色」与「全局项目角色模板」创建/编辑弹窗。
 * 复用 /api/v1/policy/resource-actions?scope=system|project 权限动作矩阵。
 */
export const RoleEditorModal: React.FC<RoleEditorModalProps> = ({
  open,
  scope,
  editingRole,
  onCancel,
  onSuccess,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resourceDefs, setResourceDefs] = useState<ResourceDefinition[]>([]);
  const [selectedActions, setSelectedActions] = useState<string[]>([]);

  const isEdit = Boolean(editingRole);
  const entityLabel = scope === 'system' ? '系统角色' : '项目角色模板';

  useEffect(() => {
    if (!open) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      form.resetFields();
      setSelectedActions([]);
      try {
        const defs = await rbacApi.getResourceActions(scope);
        if (!active) return;
        setResourceDefs(defs);

        if (editingRole) {
          form.setFieldsValue({
            name: editingRole.name,
            desc: editingRole.desc || '',
          });
          const detail =
            scope === 'system'
              ? await rbacApi.getRole('*', editingRole.name)
              : await rbacApi.getRoleTemplate(editingRole.name);
          if (!active) return;
          form.setFieldsValue({
            name: detail?.name || editingRole.name,
            desc: detail?.desc ?? editingRole.desc ?? '',
          });
          const verbs = new Set<string>();
          (detail?.rules || []).forEach((r) => {
            (r.verbs || []).forEach((v) => verbs.add(v));
          });
          setSelectedActions(Array.from(verbs));
        }
      } catch (err: unknown) {
        if (!active) return;
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          (err instanceof Error ? err.message : '') ||
          `加载${entityLabel}权限配置失败`;
        feedback.message.error(msg);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [open, scope, editingRole, form, entityLabel]);

  const toggleGroup = (def: ResourceDefinition, checked: boolean) => {
    const groupActions = (def.rules || []).map((r) => r.action);
    setSelectedActions((prev) => {
      const next = new Set(prev);
      if (checked) {
        groupActions.forEach((a) => next.add(a));
      } else {
        groupActions.forEach((a) => next.delete(a));
      }
      return Array.from(next);
    });
  };

  const toggleAction = (action: string, checked: boolean) => {
    setSelectedActions((prev) => {
      const next = new Set(prev);
      if (checked) next.add(action);
      else next.delete(action);
      return Array.from(next);
    });
  };

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      if (selectedActions.length === 0) {
        feedback.message.warning('请至少勾选一项权限动作');
        return;
      }
      setSubmitting(true);
      const name = String(values.name).trim();
      const desc = String(values.desc || '').trim();

      if (scope === 'system') {
        if (isEdit && editingRole) {
          await rbacApi.updateRole('*', editingRole.name, { desc, actions: selectedActions });
          feedback.message.success(`系统角色 [${editingRole.name}] 更新成功`);
        } else {
          await rbacApi.createRole('*', { name, desc, actions: selectedActions });
          feedback.message.success(`系统角色 [${name}] 创建成功`);
        }
      } else {
        if (isEdit && editingRole) {
          await rbacApi.updateRoleTemplate(editingRole.name, { desc, actions: selectedActions });
          feedback.message.success(`项目角色模板 [${editingRole.name}] 更新成功`);
        } else {
          await rbacApi.createRoleTemplate({ name, desc, actions: selectedActions });
          feedback.message.success(`项目角色模板 [${name}] 创建成功`);
        }
      }
      onSuccess();
    } catch (err: unknown) {
      const isFormErr = Boolean(err && typeof err === 'object' && 'errorFields' in err);
      if (!isFormErr) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          (err instanceof Error ? err.message : '') ||
          `保存${entityLabel}失败`;
        feedback.message.error(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={isEdit ? `编辑${entityLabel}: ${editingRole?.name}` : `新建${entityLabel}`}
      open={open}
      onOk={handleOk}
      onCancel={onCancel}
      confirmLoading={submitting}
      okText={isEdit ? '保存修改' : '确认创建'}
      cancelText="取消"
      width={720}
      destroyOnHidden
    >
      <Spin spinning={loading}>
        <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item
            name="name"
            label={`${entityLabel}名称`}
            rules={[{ required: true, message: `请输入${entityLabel}名称` }]}
          >
            <Input placeholder={`例如: ${scope === 'system' ? 'ops-auditor' : 'qa-lead'}`} disabled={isEdit} />
          </Form.Item>
          <Form.Item name="desc" label="角色说明">
            <Input placeholder="描述该角色适用的职责与权限边界" />
          </Form.Item>
        </Form>

        <Divider titlePlacement="start" style={{ margin: '12px 0' }}>
          权限动作矩阵（已选 <Tag color="blue">{selectedActions.length}</Tag> 项）
        </Divider>

        <div style={{ maxHeight: 340, overflowY: 'auto', paddingRight: 8 }}>
          {resourceDefs.map((def) => {
            const groupActions = (def.rules || []).map((r) => r.action);
            const checkedCount = groupActions.filter((a) => selectedActions.includes(a)).length;
            const allChecked = groupActions.length > 0 && checkedCount === groupActions.length;
            const indeterminate = checkedCount > 0 && checkedCount < groupActions.length;
            return (
              <div
                key={def.resource}
                style={{
                  padding: '8px 12px',
                  marginBottom: 8,
                  border: '1px solid #f0f0f0',
                  borderRadius: 6,
                }}
              >
                <div style={{ marginBottom: 6 }}>
                  <Checkbox
                    checked={allChecked}
                    indeterminate={indeterminate}
                    onChange={(e) => toggleGroup(def, e.target.checked)}
                  >
                    <Text strong>{def.alias || def.resource}</Text>
                    <Text type="secondary" style={{ marginLeft: 6, fontSize: 12 }}>
                      ({def.resource})
                    </Text>
                  </Checkbox>
                </div>
                <Space wrap size={[12, 6]} style={{ paddingLeft: 24 }}>
                  {(def.rules || []).map((rule) => (
                    <Checkbox
                      key={rule.action}
                      checked={selectedActions.includes(rule.action)}
                      onChange={(e) => toggleAction(rule.action, e.target.checked)}
                    >
                      {rule.alias || rule.action}
                    </Checkbox>
                  ))}
                </Space>
              </div>
            );
          })}
        </div>
      </Spin>
    </Modal>
  );
};

export default RoleEditorModal;
