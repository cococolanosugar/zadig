import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Drawer,
  Table,
  Button,
  Tag,
  Space,
  Modal,
  Form,
  Input,
  Select,
  Typography,
  Popconfirm,
  Empty,
  Alert,
  InputNumber,
  Row,
  Col,
  Divider,
} from 'antd';
import {
  TeamOutlined,
  PlusOutlined,
  ReloadOutlined,
  SyncOutlined,
  EditOutlined,
  DeleteOutlined,
  UserOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import collaborationApi, {
  type CollaborationModeItem,
  type CollaborationNewResp,
  type CollaborationProductItem,
  type CollaborationWorkflowItem,
  type Identity,
} from '../../api/collaboration';
import { settingsApi, type UserManagementItem, type UserGroupItem } from '../../api/settings';
import { workflowApi, type WorkflowV4Item } from '../../api/workflow';
import { environmentApi, type EnvironmentItem } from '../../api/environment';
import { feedback } from '../../utils/feedback';

const { Text } = Typography;

export interface CollaborationDrawerProps {
  open: boolean;
  projectName: string;
  onClose: () => void;
}

export interface CollaborationModeManagerProps {
  projectName: string;
  active?: boolean;
  /** 是否在顶部展示工具栏（抽屉模式在 Drawer extra 中放置操作按钮，Tab 模式在面板顶部展示） */
  showHeaderToolbar?: boolean;
  /** 将刷新/新建动作注册给外部容器（用于 Drawer extra） */
  onActionsReady?: (actions: { refresh: () => void; openCreate: () => void; loading: boolean }) => void;
}

const WORKFLOW_VERB_OPTIONS = [
  { label: '查看', value: 'get_workflow' },
  { label: '编辑', value: 'edit_workflow' },
  { label: '执行', value: 'run_workflow' },
  { label: '回滚', value: 'rollback_workflow' },
  { label: '调试', value: 'debug_workflow' },
];

const PRODUCT_VERB_OPTIONS = [
  { label: '查看', value: 'get_environment' },
  { label: '配置', value: 'config_environment' },
  { label: '管理服务实例', value: 'manage_environment' },
  { label: '重启', value: 'restart_environment' },
  { label: '回滚', value: 'rollback_environment' },
  { label: '调整副本', value: 'scale_environment' },
  { label: '服务调试', value: 'debug_pod' },
];

export const CollaborationModeManager: React.FC<CollaborationModeManagerProps> = ({
  projectName,
  active = true,
  showHeaderToolbar = true,
  onActionsReady,
}) => {
  const [loading, setLoading] = useState<boolean>(false);
  const [modes, setModes] = useState<CollaborationModeItem[]>([]);
  const [syncStatus, setSyncStatus] = useState<CollaborationNewResp | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [usersBrief, setUsersBrief] = useState<UserManagementItem[]>([]);
  const [groups, setGroups] = useState<UserGroupItem[]>([]);
  const [projectWorkflows, setProjectWorkflows] = useState<WorkflowV4Item[]>([]);
  const [projectEnvs, setProjectEnvs] = useState<EnvironmentItem[]>([]);

  // 新建 / 编辑 Modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingMode, setEditingMode] = useState<CollaborationModeItem | null>(null);
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState<boolean>(false);

  const fetchModes = useCallback(async () => {
    if (!projectName) return;
    setLoading(true);
    try {
      const data = await collaborationApi.getCollaborationModes(projectName);
      setModes(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '获取协同模式列表失败';
      feedback.message.error(msg);
      setModes([]);
    } finally {
      setLoading(false);
    }
  }, [projectName]);

  const checkSync = useCallback(async () => {
    if (!projectName) return;
    try {
      const res = await collaborationApi.getCollaborationNew(projectName);
      setSyncStatus(res);
    } catch {
      setSyncStatus(null);
    }
  }, [projectName]);

  const fetchReferences = useCallback(async () => {
    if (!projectName) return;
    settingsApi.getUsersBrief().then(setUsersBrief).catch(() => setUsersBrief([]));
    settingsApi.getUserGroups().then(setGroups).catch(() => setGroups([]));
    workflowApi.getWorkflows(projectName).then(setProjectWorkflows).catch(() => setProjectWorkflows([]));
    environmentApi.getEnvironments(projectName, false).then(setProjectEnvs).catch(() => setProjectEnvs([]));
  }, [projectName]);

  useEffect(() => {
    if (active && projectName) {
      fetchModes();
      checkSync();
      fetchReferences();
    }
  }, [active, projectName, fetchModes, checkSync, fetchReferences]);

  const handleSync = async () => {
    if (!projectName) return;
    setSyncing(true);
    try {
      await collaborationApi.syncCollaborationInstance(projectName, syncStatus?.product || []);
      feedback.message.success('协同模式资源实例已成功同步');
      checkSync();
      fetchModes();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '同步协同实例失败';
      feedback.message.error(msg);
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenCreate = useCallback(() => {
    setEditingMode(null);
    form.resetFields();
    form.setFieldsValue({
      recycle_day: 7,
      deploy_type: 'k8s',
      members: [],
      workflows: [],
      products: [],
    });
    setModalOpen(true);
  }, [form]);

  useEffect(() => {
    onActionsReady?.({ refresh: fetchModes, openCreate: handleOpenCreate, loading });
  }, [onActionsReady, fetchModes, handleOpenCreate, loading]);

  const handleOpenEdit = (item: CollaborationModeItem) => {
    setEditingMode(item);
    form.setFieldsValue({
      name: item.name,
      members: item.members || [],
      deploy_type: item.deploy_type || 'k8s',
      recycle_day: item.recycle_day ?? 7,
      workflows: (item.workflows || []).map((w) => ({
        name: w.name,
        collaboration_type: w.collaboration_type || 'share',
        verbs: w.verbs || ['get_workflow', 'run_workflow'],
        workflow_type: w.workflow_type || 'custom',
      })),
      products: (item.products || []).map((p) => ({
        name: p.name,
        collaboration_type: p.collaboration_type || 'share',
        recycle_day: p.recycle_day ?? item.recycle_day ?? 7,
        verbs: p.verbs || ['get_environment'],
      })),
    });
    setModalOpen(true);
  };

  const groupIdSet = useMemo(
    () => new Set(groups.map((g) => g.group_id || g.id).filter(Boolean)),
    [groups]
  );

  const buildMemberInfo = (members: string[]): Identity[] => {
    return members.map((id) =>
      groupIdSet.has(id)
        ? { identity_type: 'group' as const, gid: id }
        : { identity_type: 'user' as const, uid: id }
    );
  };

  const handleFormSubmit = async () => {
    if (!projectName) return;
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const members: string[] = Array.isArray(values.members) ? values.members : [];
      const member_info = buildMemberInfo(members);
      const workflows: CollaborationWorkflowItem[] = Array.isArray(values.workflows)
        ? values.workflows
            .filter((w: { name?: string }) => Boolean(w?.name))
            .map((w: { name: string; collaboration_type?: string; verbs?: string[]; workflow_type?: string }) => {
              const matched = projectWorkflows.find((pw) => pw.name === w.name);
              return {
                name: w.name,
                display_name: matched?.display_name || w.name,
                workflow_type: w.workflow_type || 'custom',
                collaboration_type: w.collaboration_type || 'share',
                verbs: Array.isArray(w.verbs) ? w.verbs : ['get_workflow'],
              };
            })
        : [];
      const products: CollaborationProductItem[] = Array.isArray(values.products)
        ? values.products
            .filter((p: { name?: string }) => Boolean(p?.name))
            .map((p: { name: string; collaboration_type?: string; recycle_day?: number; verbs?: string[] }) => ({
              name: p.name,
              collaboration_type: p.collaboration_type || 'share',
              recycle_day: Number(p.recycle_day ?? values.recycle_day ?? 0),
              verbs: Array.isArray(p.verbs) ? p.verbs : ['get_environment'],
            }))
        : [];

      if (editingMode) {
        await collaborationApi.updateCollaborationMode(projectName, editingMode.name, {
          name: values.name.trim(),
          project_name: projectName,
          members,
          member_info,
          deploy_type: values.deploy_type || editingMode.deploy_type || 'k8s',
          recycle_day: Number(values.recycle_day),
          products,
          workflows,
          revision: editingMode.revision,
        });
        feedback.message.success('更新协同模式成功');
      } else {
        await collaborationApi.createCollaborationMode(projectName, {
          name: values.name.trim(),
          project_name: projectName,
          members,
          member_info,
          deploy_type: values.deploy_type || 'k8s',
          recycle_day: Number(values.recycle_day),
          products,
          workflows,
        });
        feedback.message.success('创建协同模式成功');
      }
      setModalOpen(false);
      fetchModes();
      checkSync();
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      const msg = err instanceof Error ? err.message : '保存协同模式失败';
      feedback.message.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (name: string) => {
    if (!projectName) return;
    try {
      await collaborationApi.deleteCollaborationMode(projectName, name);
      feedback.message.success('协同模式已删除');
      fetchModes();
      checkSync();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '删除协同模式失败';
      feedback.message.error(msg);
    }
  };

  const memberOptions = useMemo(() => {
    const userOpts = usersBrief.map((u) => ({
      value: u.uid,
      label: `用户: ${u.name || u.account || u.uid}${u.account && u.name ? ` (${u.account})` : ''}`,
    }));
    const groupOpts = groups.map((g) => ({
      value: g.group_id || g.id,
      label: `用户组: ${g.name}`,
    }));
    return [...userOpts, ...groupOpts];
  }, [usersBrief, groups]);

  const resolveMemberLabel = (id: string) => {
    const u = usersBrief.find((item) => item.uid === id);
    if (u) return u.name || u.account || id;
    const g = groups.find((item) => (item.group_id || item.id) === id);
    if (g) return `${g.name} (组)`;
    return id;
  };

  const workflowOptions = useMemo(
    () =>
      projectWorkflows.map((w) => ({
        label: w.display_name ? `${w.display_name} (${w.name})` : w.name,
        value: w.name,
      })),
    [projectWorkflows]
  );

  const envOptions = useMemo(
    () =>
      projectEnvs.map((env) => ({
        label: env.name,
        value: env.name,
      })),
    [projectEnvs]
  );

  const showSyncAlert = Boolean(
    syncStatus &&
      (syncStatus.ifSync ||
        (syncStatus.product && syncStatus.product.length > 0) ||
        (syncStatus.workflow && syncStatus.workflow.length > 0))
  );

  const columns: ColumnsType<CollaborationModeItem> = [
    {
      title: '协作模式名称',
      dataIndex: 'name',
      key: 'name',
      render: (name) => (
        <Space orientation="horizontal" size={6}>
          <TeamOutlined style={{ color: '#0066ff' }} />
          <Text strong style={{ fontSize: 13 }}>
            {name}
          </Text>
        </Space>
      ),
    },
    {
      title: '参与成员',
      dataIndex: 'members',
      key: 'members',
      render: (members: string[]) => {
        if (!members || members.length === 0) return <Tag color="default">所有用户</Tag>;
        return (
          <Space wrap size={[4, 4]}>
            {members.slice(0, 3).map((m) => (
              <Tag key={m} color="blue" icon={<UserOutlined />}>
                {resolveMemberLabel(m)}
              </Tag>
            ))}
            {members.length > 3 && <Tag>+{members.length - 3}</Tag>}
          </Space>
        );
      },
    },
    {
      title: '环境基准',
      key: 'products',
      width: 110,
      render: (_, r) => <Text>{r.products?.length || 0} 个</Text>,
    },
    {
      title: '工作流基准',
      key: 'workflows',
      width: 110,
      render: (_, r) => <Text>{r.workflows?.length || 0} 条</Text>,
    },
    {
      title: '回收周期',
      dataIndex: 'recycle_day',
      key: 'recycle_day',
      width: 120,
      render: (d) => (d ? `${d} 天` : '永不自动回收'),
    },
    {
      title: '操作',
      key: 'action',
      width: 150,
      render: (_, record) => (
        <Space size="middle">
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => handleOpenEdit(record)}
          >
            编辑
          </Button>
          <Popconfirm
            title={`确认删除协作模式 [${record.name}]？`}
            onConfirm={() => handleDelete(record.name)}
            okText="删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
          >
            <Button type="link" size="small" danger icon={<DeleteOutlined />}>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      {showHeaderToolbar && (
        <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <Text type="secondary" style={{ fontSize: 13 }}>
            协作模式允许团队成员基于基准环境与工作流按需派生专属（独享）或共享开发调试资源。
          </Text>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchModes} loading={loading}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleOpenCreate}>
              新建协作模式
            </Button>
          </Space>
        </div>
      )}

      {!showHeaderToolbar && (
        <div style={{ marginBottom: 12 }}>
          <Text type="secondary" style={{ fontSize: 13 }}>
            协作模式允许团队成员在同一基准项目下按需独占专属环境与工作流，提升多分支并发联调效率。
          </Text>
        </div>
      )}

      {showSyncAlert && (
        <Alert
          title="协同资源待同步"
          description="检测到团队协作策略已调整，包含为当前用户自动派生的专属环境或工作流，建议立即同步更新。"
          type="info"
          showIcon
          action={
            <Button
              type="primary"
              size="small"
              icon={<SyncOutlined spin={syncing} />}
              onClick={handleSync}
              loading={syncing}
            >
              立即同步实例
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      )}

      <Table
        rowKey="name"
        columns={columns}
        dataSource={modes}
        loading={loading}
        pagination={false}
        size="small"
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="暂无协作模式配置，可点击右上角新建"
            />
          ),
        }}
      />

      {/* 新建 / 编辑协作模式 Modal */}
      <Modal
        title={editingMode ? `编辑协作模式: ${editingMode.name}` : '新建协作模式'}
        open={modalOpen}
        onOk={handleFormSubmit}
        confirmLoading={submitting}
        onCancel={() => setModalOpen(false)}
        destroyOnHidden
        width={680}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
          <Row gutter={16}>
            <Col span={10}>
              <Form.Item
                name="name"
                label="协作模式名称"
                rules={[
                  { required: true, message: '请输入协作模式名称' },
                  {
                    pattern: /^[\u4e00-\u9fa5a-zA-Z0-9_\-\s]+$/,
                    message: '名称只能包含中文、英文、数字、下划线、短横线和空格',
                  },
                ]}
              >
                <Input placeholder="例如：feature-dev-collab" disabled={!!editingMode} />
              </Form.Item>
            </Col>
            <Col span={7}>
              <Form.Item name="deploy_type" label="部署架构">
                <Select
                  options={[
                    { label: 'Kubernetes (K8s)', value: 'k8s' },
                    { label: 'Helm Chart', value: 'helm' },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={7}>
              <Form.Item
                name="recycle_day"
                label="默认回收周期 (天)"
                tooltip="0 表示永不自动回收"
              >
                <InputNumber min={0} max={365} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="members"
            label="参与成员（用户 / 用户组）"
            extra="支持搜索选择用户或用户组；不选则表示对所有项目成员生效"
          >
            <Select
              mode="multiple"
              showSearch={{
                optionFilterProp: 'label',
                filterOption: (input, option) => {
                  const label = String(option?.label ?? '').toLowerCase();
                  const value = String(option?.value ?? '').toLowerCase();
                  const q = input.toLowerCase();
                  return label.includes(q) || value.includes(q);
                },
              }}
              placeholder="搜索并选择用户或用户组"
              style={{ width: '100%' }}
              options={memberOptions}
            />
          </Form.Item>

          <Divider titlePlacement="left" style={{ margin: '12px 0' }}>
            <Text style={{ fontSize: 13 }}>工作流权限与协作用法</Text>
          </Divider>
          <Form.List name="workflows">
            {(fields, { add, remove }) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {fields.map(({ key, name, ...restField }) => (
                  <Row gutter={8} key={key} align="middle">
                    <Col span={8}>
                      <Form.Item
                        {...restField}
                        name={[name, 'name']}
                        rules={[{ required: true, message: '选择工作流' }]}
                        style={{ marginBottom: 0 }}
                      >
                        <Select
                          placeholder="选择基准工作流"
                          options={workflowOptions}
                          showSearch={{ optionFilterProp: 'label' }}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={5}>
                      <Form.Item
                        {...restField}
                        name={[name, 'collaboration_type']}
                        initialValue="share"
                        style={{ marginBottom: 0 }}
                      >
                        <Select
                          options={[
                            { label: '共享 (share)', value: 'share' },
                            { label: '独享 (new)', value: 'new' },
                          ]}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={9}>
                      <Form.Item
                        {...restField}
                        name={[name, 'verbs']}
                        initialValue={['get_workflow', 'run_workflow']}
                        style={{ marginBottom: 0 }}
                      >
                        <Select
                          mode="multiple"
                          maxTagCount={2}
                          placeholder="授权操作"
                          options={WORKFLOW_VERB_OPTIONS}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={2}>
                      <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(name)} />
                    </Col>
                  </Row>
                ))}
                <Button
                  type="dashed"
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={() => add({ collaboration_type: 'share', verbs: ['get_workflow', 'run_workflow'] })}
                >
                  添加工作流基准
                </Button>
              </div>
            )}
          </Form.List>

          <Divider titlePlacement="left" style={{ margin: '16px 0 12px' }}>
            <Text style={{ fontSize: 13 }}>环境权限与协作用法</Text>
          </Divider>
          <Form.List name="products">
            {(fields, { add, remove }) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {fields.map(({ key, name, ...restField }) => (
                  <Row gutter={8} key={key} align="middle">
                    <Col span={7}>
                      <Form.Item
                        {...restField}
                        name={[name, 'name']}
                        rules={[{ required: true, message: '选择环境' }]}
                        style={{ marginBottom: 0 }}
                      >
                        <Select
                          placeholder="选择基准环境"
                          options={envOptions}
                          showSearch={{ optionFilterProp: 'label' }}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={5}>
                      <Form.Item
                        {...restField}
                        name={[name, 'collaboration_type']}
                        initialValue="share"
                        style={{ marginBottom: 0 }}
                      >
                        <Select
                          options={[
                            { label: '共享 (share)', value: 'share' },
                            { label: '独享 (new)', value: 'new' },
                          ]}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={4}>
                      <Form.Item
                        {...restField}
                        name={[name, 'recycle_day']}
                        initialValue={7}
                        style={{ marginBottom: 0 }}
                      >
                        <InputNumber min={0} max={365} suffix="天" style={{ width: '100%' }} />
                      </Form.Item>
                    </Col>
                    <Col span={6}>
                      <Form.Item
                        {...restField}
                        name={[name, 'verbs']}
                        initialValue={['get_environment']}
                        style={{ marginBottom: 0 }}
                      >
                        <Select
                          mode="multiple"
                          maxTagCount={1}
                          placeholder="授权操作"
                          options={PRODUCT_VERB_OPTIONS}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={2}>
                      <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(name)} />
                    </Col>
                  </Row>
                ))}
                <Button
                  type="dashed"
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={() => add({ collaboration_type: 'share', recycle_day: 7, verbs: ['get_environment'] })}
                >
                  添加环境基准
                </Button>
              </div>
            )}
          </Form.List>
        </Form>
      </Modal>
    </>
  );
};

export const CollaborationDrawer: React.FC<CollaborationDrawerProps> = ({
  open,
  projectName,
  onClose,
}) => {
  const [drawerActions, setDrawerActions] = useState<{
    refresh: () => void;
    openCreate: () => void;
    loading: boolean;
  } | null>(null);

  return (
    <Drawer
      title={
        <Space>
          <TeamOutlined style={{ color: '#0066ff' }} />
          <span>协作模式管理 ({projectName})</span>
        </Space>
      }
      placement="right"
      open={open}
      onClose={onClose}
      size="large"
      extra={
        drawerActions && (
          <Space>
            <Button icon={<ReloadOutlined />} onClick={drawerActions.refresh} loading={drawerActions.loading}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={drawerActions.openCreate}>
              新建协作模式
            </Button>
          </Space>
        )
      }
    >
      <CollaborationModeManager
        projectName={projectName}
        active={open}
        showHeaderToolbar={false}
        onActionsReady={setDrawerActions}
      />
    </Drawer>
  );
};

export default CollaborationDrawer;
