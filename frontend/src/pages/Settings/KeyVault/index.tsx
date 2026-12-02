import React, { useRef, useState, useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import {
  ProTable,
  ModalForm,
  ProFormText,
  ProFormTextArea,
  ProFormSwitch,
  ProFormSelect,
} from '@ant-design/pro-components';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { Button, Space, Popconfirm, Typography, Tag, Dropdown } from 'antd';
import {
  PlusOutlined,
  DeleteOutlined,
  KeyOutlined,
  EditOutlined,
  FolderOutlined,
  DownOutlined,
} from '@ant-design/icons';
import http from '../../../api/client';
import { feedback } from '../../../utils/feedback';

const { Text } = Typography;

// /api/aslan/system/keyvault — models.KeyVaultItem (变量组/共享变量)
interface KeyVaultItem {
  id: string;
  group: string;
  key: string;
  value?: string;
  is_sensitive?: boolean;
  description?: string;
  project_name?: string;
  is_system_wide?: boolean;
  updated_by?: string;
  updated_at?: number;
}

interface KeyVaultGroupResp {
  name: string;
  kvs?: KeyVaultItem[];
}

interface KeyVaultListResp {
  groups?: KeyVaultGroupResp[];
}

export const KeyVaultPage: React.FC = () => {
  const { projectName = '' } = useParams<{ projectName?: string }>();
  const isProjectScope = Boolean(projectName);

  const actionRef = useRef<ActionType>(null);
  const [editingItem, setEditingItem] = useState<KeyVaultItem | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [groupNames, setGroupNames] = useState<string[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string>('all');

  useEffect(() => {
    setSelectedGroup('all');
    actionRef.current?.reload();
  }, [projectName]);

  const scopeQueryParams = useMemo(
    () => (isProjectScope ? { projectName } : { isSystem: 'true' }),
    [isProjectScope, projectName]
  );

  const handleOpenEdit = async (record: KeyVaultItem) => {
    setEditingItem(record);
    setEditModalOpen(true);
    if (!record.id) return;
    setLoadingDetail(true);
    try {
      const detail = await http.get<KeyVaultItem>(
        `/api/aslan/system/keyvault/items/${encodeURIComponent(record.id)}`,
        { skipErrorHandler: true }
      );
      if (detail && detail.id) {
        setEditingItem(detail);
      }
    } catch {
      // ignore if detail decryption fails; fallback to row record
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleUpdate = async (values: Record<string, unknown>) => {
    if (!editingItem) return false;
    try {
      await http.put(`/api/aslan/system/keyvault/items/${encodeURIComponent(editingItem.id)}`, {
        group: editingItem.group || 'default',
        key: editingItem.key,
        value: String(values.value ?? ''),
        is_sensitive: Boolean(values.is_sensitive),
        description: String(values.description || ''),
        project_name: isProjectScope ? projectName : editingItem.project_name || '',
        is_system_wide: isProjectScope ? false : Boolean(editingItem.is_system_wide ?? true),
      });
      feedback.message.success('凭据已成功更新');
      setEditModalOpen(false);
      setEditingItem(null);
      actionRef.current?.reload();
      return true;
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (err instanceof Error ? err.message : '') ||
        '更新共享变量失败，请检查网络与权限';
      feedback.message.error(msg);
      return false;
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await http.delete(`/api/aslan/system/keyvault/items/${encodeURIComponent(id)}`);
      feedback.message.success('共享变量已删除');
      actionRef.current?.reload();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (err instanceof Error ? err.message : '') ||
        '删除共享变量失败，请检查权限';
      feedback.message.error(msg);
    }
  };

  const handleDeleteGroup = async (group: string) => {
    try {
      await http.delete(`/api/aslan/system/keyvault/groups/${encodeURIComponent(group)}`, {
        params: scopeQueryParams,
      });
      feedback.message.success(`分组 [${group}] 及组内变量已删除`);
      if (selectedGroup === group) {
        setSelectedGroup('all');
      }
      actionRef.current?.reload();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (err instanceof Error ? err.message : '') ||
        '删除变量分组失败，请检查权限';
      feedback.message.error(msg);
    }
  };

  const handleSave = async (values: Record<string, unknown>) => {
    try {
      const targetProject = isProjectScope
        ? projectName
        : String(values.project_name || '').trim();
      const isSystemWide = !isProjectScope && !targetProject;
      await http.post('/api/aslan/system/keyvault/items', {
        group: String(values.group || 'default').trim(),
        key: String(values.key || '').trim(),
        value: String(values.value ?? ''),
        is_sensitive: Boolean(values.is_sensitive),
        description: String(values.description || ''),
        project_name: targetProject,
        is_system_wide: isSystemWide,
      });
      feedback.message.success('共享变量已保存');
      actionRef.current?.reload();
      return true;
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (err instanceof Error ? err.message : '') ||
        '保存失败，请检查网络与权限';
      feedback.message.error(msg);
      return false;
    }
  };

  const columns: ProColumns<KeyVaultItem>[] = [
    {
      title: '变量组',
      dataIndex: 'group',
      key: 'group',
      render: (_, record) => <Tag color="geekblue">{String(record.group || 'default')}</Tag>,
    },
    {
      title: '变量名 (Key)',
      dataIndex: 'key',
      key: 'key',
      render: (_, record) => (
        <Space orientation="horizontal">
          <KeyOutlined style={{ color: '#0066ff' }} />
          <Text strong copyable>
            {record.key}
          </Text>
        </Space>
      ),
    },
    {
      title: '值',
      dataIndex: 'value',
      key: 'value',
      render: (_, record) =>
        record.is_sensitive ? (
          <Text type="secondary">****** (敏感值)</Text>
        ) : (
          <Text code style={{ fontSize: 12 }}>
            {String(record.value || '-')}
          </Text>
        ),
    },
    {
      title: '敏感',
      dataIndex: 'is_sensitive',
      key: 'is_sensitive',
      render: (v) => (v ? <Tag color="volcano">敏感</Tag> : <Tag color="default">普通</Tag>),
    },
    {
      title: '作用范围',
      key: 'scope',
      render: (_, record) =>
        record.is_system_wide ? (
          <Tag color="gold">全系统</Tag>
        ) : (
          <Tag color="blue">{String(record.project_name || projectName || '-')}</Tag>
        ),
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
      render: (d) => <Text type="secondary">{String(d || '-')}</Text>,
    },
    {
      title: '更新',
      key: 'updated',
      render: (_, record) => (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {record.updated_at
            ? `${new Date(record.updated_at * 1000).toLocaleDateString()} · ${record.updated_by || '-'}`
            : '-'}
        </Text>
      ),
    },
    {
      title: '操作',
      valueType: 'option',
      key: 'option',
      render: (_, record) => [
        <Button
          key="edit"
          type="link"
          size="small"
          icon={<EditOutlined />}
          onClick={() => handleOpenEdit(record)}
        >
          编辑
        </Button>,
        <Popconfirm
          key="delete"
          title={`确定删除变量 [${record.group}/${record.key}]？`}
          onConfirm={() => handleDelete(record.id)}
          okText="删除"
          cancelText="取消"
        >
          <Button type="link" size="small" danger icon={<DeleteOutlined />}>
            删除
          </Button>
        </Popconfirm>,
      ],
    },
  ];

  return (
    <div>
      <ProTable<KeyVaultItem>
        headerTitle={
          isProjectScope
            ? `项目共享变量 (${projectName})`
            : '系统变量组 · 共享变量 (Key Vault)'
        }
        actionRef={actionRef}
        rowKey="id"
        search={false}
        cardBordered={false}
        params={{ projectName, selectedGroup }}
        options={{ density: false, fullScreen: true, reload: true, setting: false }}
        request={async () => {
          try {
            const res = await http.get<KeyVaultListResp | KeyVaultItem[]>(
              '/api/aslan/system/keyvault/items',
              {
                params: scopeQueryParams,
                skipErrorHandler: true,
              }
            );
            let list: KeyVaultItem[] = [];
            const discoveredGroups = new Set<string>();
            if (Array.isArray(res)) {
              list = res;
              res.forEach((item) => {
                if (item.group) discoveredGroups.add(item.group);
              });
            } else if (res && Array.isArray(res.groups)) {
              res.groups.forEach((grp) => {
                if (grp.name) discoveredGroups.add(grp.name);
                (grp.kvs || []).forEach((kv) => {
                  list.push({
                    ...kv,
                    group: kv.group || grp.name,
                  });
                });
              });
            }
            setGroupNames(Array.from(discoveredGroups));
            const filtered =
              selectedGroup === 'all' ? list : list.filter((item) => item.group === selectedGroup);
            return { data: filtered, success: true, total: filtered.length };
          } catch {
            setGroupNames([]);
            return { data: [], success: true, total: 0 };
          }
        }}
        columns={columns}
        toolBarRender={() => [
          groupNames.length > 0 ? (
            <ProFormSelect
              key="group-filter"
              noStyle
              fieldProps={{
                style: { width: 170 },
                value: selectedGroup,
                onChange: (val: string) => setSelectedGroup(val || 'all'),
                options: [
                  { label: '全部分组', value: 'all' },
                  ...groupNames.map((g) => ({ label: `分组: ${g}`, value: g })),
                ],
              }}
            />
          ) : null,
          groupNames.length > 0 ? (
            <Dropdown
              key="delete-group"
              menu={{
                items: groupNames.map((g) => ({
                  key: g,
                  icon: <FolderOutlined />,
                  label: (
                    <Popconfirm
                      title={`确定删除分组 [${g}] 及其所有变量？`}
                      onConfirm={() => handleDeleteGroup(g)}
                      okText="删除"
                      cancelText="取消"
                    >
                      <span style={{ color: '#ff4d4f' }}>删除分组: {g}</span>
                    </Popconfirm>
                  ),
                })),
              }}
            >
              <Button icon={<DeleteOutlined />} danger>
                删除分组 <DownOutlined style={{ fontSize: 10 }} />
              </Button>
            </Dropdown>
          ) : null,
          <ModalForm
            key="add-kv"
            title={isProjectScope ? `新建项目共享变量 (${projectName})` : '新建系统共享变量'}
            trigger={
              <Button type="primary" icon={<PlusOutlined />}>
                新建变量
              </Button>
            }
            width={560}
            onFinish={handleSave}
          >
            <ProFormText
              name="group"
              label="变量组名称"
              placeholder="例如: common-config（输入新分组名即可创建新组）"
              initialValue={selectedGroup !== 'all' ? selectedGroup : 'default'}
              rules={[{ required: true, message: '请输入变量组名称' }]}
            />
            <ProFormText
              name="key"
              label="变量名 (Key)"
              placeholder="例如: DB_HOST"
              rules={[
                { required: true, message: '请输入变量名' },
                { pattern: /^[A-Za-z0-9_.-]+$/, message: '仅支持字母、数字、下划线、点与连字符' },
              ]}
            />
            <ProFormTextArea name="value" label="变量值" placeholder="变量值内容" />
            <ProFormSwitch name="is_sensitive" label="敏感值（回显时脱敏）" />
            {!isProjectScope && (
              <ProFormText
                name="project_name"
                label="归属项目 (留空为全系统全局变量)"
                placeholder="留空即系统级共享变量"
              />
            )}
            <ProFormTextArea name="description" label="描述" placeholder="变量用途说明" />
          </ModalForm>,
        ]}
      />

      {/* 编辑共享变量 Modal（PUT /keyvault/items/:id） */}
      <ModalForm
        key={`edit-kv-${editingItem?.id || 'none'}-${loadingDetail ? 'loading' : 'ready'}`}
        title={`编辑共享变量: ${editingItem?.group || 'default'}/${editingItem?.key || ''}`}
        open={editModalOpen}
        onOpenChange={(open) => {
          setEditModalOpen(open);
          if (!open) setEditingItem(null);
        }}
        onFinish={handleUpdate}
        width={560}
        modalProps={{ destroyOnHidden: true, loading: loadingDetail }}
        initialValues={{
          value: editingItem?.value ?? '',
          is_sensitive: editingItem?.is_sensitive || false,
          description: editingItem?.description ?? '',
        }}
      >
        <ProFormText name="group_display" label="变量组名称" disabled initialValue={editingItem?.group || 'default'} />
        <ProFormText name="key_display" label="变量名 (Key)" disabled initialValue={editingItem?.key} />
        <ProFormTextArea name="value" label="变量值" placeholder="变量值内容" />
        <ProFormSwitch name="is_sensitive" label="敏感值（回显时脱敏）" />
        <ProFormTextArea name="description" label="描述" placeholder="变量用途说明" />
      </ModalForm>
    </div>
  );
};

export default KeyVaultPage;
