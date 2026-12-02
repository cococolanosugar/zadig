import React, { useState, useEffect, useCallback } from 'react';
import {
  Drawer,
  Tabs,
  Table,
  Button,
  Space,
  Tag,
  Typography,
  Modal,
  Form,
  Input,
  Select,
  Switch,
  Popconfirm,
  Card,
  Alert,
} from 'antd';
import {
  ThunderboltOutlined,
  BranchesOutlined,
  ClockCircleOutlined,
  ApiOutlined,
  LinkOutlined,
  CopyOutlined,
  PlusOutlined,
  DeleteOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { workflowApi } from '../../api/workflow';
import { feedback } from '../../utils/feedback';

const { Text, Paragraph } = Typography;

export interface WorkflowTriggerConfigDrawerProps {
  open: boolean;
  onClose: () => void;
  workflowName: string;
  projectName: string;
}

export const WorkflowTriggerConfigDrawer: React.FC<WorkflowTriggerConfigDrawerProps> = ({
  open,
  onClose,
  workflowName,
  projectName,
}) => {
  const [activeTab, setActiveTab] = useState<string>('git');
  const [loading, setLoading] = useState(false);

  // Git Webhook State
  const [gitWebhooks, setGitWebhooks] = useState<any[]>([]);
  const [gitModalOpen, setGitModalOpen] = useState(false);
  const [gitForm] = Form.useForm();
  const [submittingGit, setSubmittingGit] = useState(false);

  // Cron State
  const [cronTriggers, setCronTriggers] = useState<any[]>([]);
  const [cronModalOpen, setCronModalOpen] = useState(false);
  const [cronForm] = Form.useForm();
  const [submittingCron, setSubmittingCron] = useState(false);

  // General Hook State
  const [generalHooks, setGeneralHooks] = useState<any[]>([]);
  const [generalModalOpen, setGeneralModalOpen] = useState(false);
  const [generalForm] = Form.useForm();
  const [submittingGeneral, setSubmittingGeneral] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const jiraWebhookUrl = `${origin}/api/aslan/system/project_management/jira/webhook/${encodeURIComponent(workflowName)}/default`;
  const meegoWebhookUrl = `${origin}/api/aslan/system/project_management/meego/webhook/${encodeURIComponent(workflowName)}/default`;

  const copyToClipboard = (text: string, title: string) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        feedback.message.success(`${title}已复制到剪贴板`);
      }).catch(() => {
        feedback.message.info(`复制失败，请手动选中复制: ${text}`);
      });
    } else {
      feedback.message.info(`请手动选中复制: ${text}`);
    }
  };

  const loadAllTriggers = useCallback(async () => {
    if (!workflowName) return;
    setLoading(true);
    try {
      const [gitRes, cronRes, generalRes] = await Promise.allSettled([
        workflowApi.listGitWebhooks(workflowName),
        workflowApi.listCronTriggers(workflowName),
        workflowApi.listGeneralHooks(workflowName),
      ]);

      if (gitRes.status === 'fulfilled') {
        setGitWebhooks(Array.isArray(gitRes.value) ? gitRes.value : []);
      }
      if (cronRes.status === 'fulfilled') {
        setCronTriggers(Array.isArray(cronRes.value) ? cronRes.value : []);
      }
      if (generalRes.status === 'fulfilled') {
        setGeneralHooks(Array.isArray(generalRes.value) ? generalRes.value : []);
      }
    } finally {
      setLoading(false);
    }
  }, [workflowName]);

  useEffect(() => {
    if (open && workflowName) {
      loadAllTriggers();
    }
  }, [open, workflowName, loadAllTriggers]);

  // Handlers for Git Webhooks
  const handleCreateGitWebhook = async (values: any) => {
    setSubmittingGit(true);
    try {
      await workflowApi.createGitWebhook(workflowName, {
        name: values.name,
        repo: values.repo,
        branch: values.branch,
        events: values.events || ['push'],
        match_type: values.match_type || 'exact',
        enabled: values.enabled !== false,
      });
      feedback.message.success('Git Webhook 触发器创建成功');
      setGitModalOpen(false);
      gitForm.resetFields();
      loadAllTriggers();
    } catch (err: any) {
      feedback.message.error(err?.message || '创建 Git Webhook 失败');
    } finally {
      setSubmittingGit(false);
    }
  };

  const handleDeleteGitWebhook = async (name: string) => {
    try {
      await workflowApi.deleteGitWebhook(workflowName, name);
      feedback.message.success('Git Webhook 触发器已删除');
      loadAllTriggers();
    } catch (err: any) {
      feedback.message.error(err?.message || '删除 Git Webhook 失败');
    }
  };

  // Handlers for Cron Triggers
  const handleCreateCronTrigger = async (values: any) => {
    setSubmittingCron(true);
    try {
      await workflowApi.createCronTrigger(workflowName, {
        cron: values.cron,
        enabled: values.enabled !== false,
        desc: values.desc || '',
      });
      feedback.message.success('定时调度触发器创建成功');
      setCronModalOpen(false);
      cronForm.resetFields();
      loadAllTriggers();
    } catch (err: any) {
      feedback.message.error(err?.message || '创建定时调度失败');
    } finally {
      setSubmittingCron(false);
    }
  };

  const handleDeleteCronTrigger = async (id: string) => {
    try {
      await workflowApi.deleteCronTrigger(workflowName, id);
      feedback.message.success('定时调度触发器已删除');
      loadAllTriggers();
    } catch (err: any) {
      feedback.message.error(err?.message || '删除定时调度失败');
    }
  };

  // Handlers for General Webhook
  const handleCreateGeneralHook = async (values: any) => {
    setSubmittingGeneral(true);
    try {
      await workflowApi.createGeneralHook(workflowName, {
        name: values.name,
        description: values.desc || values.description || '',
        enabled: values.enabled !== false,
      });
      feedback.message.success('通用 Webhook 创建成功');
      setGeneralModalOpen(false);
      generalForm.resetFields();
      loadAllTriggers();
    } catch (err: any) {
      feedback.message.error(err?.message || '创建通用 Webhook 失败');
    } finally {
      setSubmittingGeneral(false);
    }
  };

  const handleDeleteGeneralHook = async (name: string) => {
    try {
      await workflowApi.deleteGeneralHook(workflowName, name);
      feedback.message.success('通用 Webhook 已删除');
      loadAllTriggers();
    } catch (err: any) {
      feedback.message.error(err?.message || '删除通用 Webhook 失败');
    }
  };

  const gitColumns: ColumnsType<any> = [
    {
      title: '触发器名称',
      dataIndex: 'name',
      key: 'name',
      render: (v) => <Text strong>{v || '默认 Git 触发器'}</Text>,
    },
    {
      title: '代码库',
      dataIndex: 'repo',
      key: 'repo',
      render: (v) => v || '-',
    },
    {
      title: '目标分支',
      dataIndex: 'branch',
      key: 'branch',
      render: (v) => <Tag color="blue">{v || 'master/main'}</Tag>,
    },
    {
      title: '触发事件',
      dataIndex: 'events',
      key: 'events',
      render: (events: string[]) => (
        <Space size={4}>
          {(events || ['push']).map((e) => (
            <Tag key={e} color="geekblue">{e}</Tag>
          ))}
        </Space>
      ),
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      key: 'enabled',
      render: (enabled) => (
        <Tag color={enabled !== false ? 'success' : 'default'}>
          {enabled !== false ? '已启用' : '已禁用'}
        </Tag>
      ),
    },
    {
      title: '操作',
      key: 'action',
      render: (_, record) => (
        <Popconfirm
          title="确认删除该 Git 触发器？"
          onConfirm={() => handleDeleteGitWebhook(record.name || record.trigger_name)}
        >
          <Button type="link" danger size="small" icon={<DeleteOutlined />}>
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ];

  const cronColumns: ColumnsType<any> = [
    {
      title: '调度表达式 (Cron)',
      dataIndex: 'cron',
      key: 'cron',
      render: (v) => <Text code>{v || '* * * * *'}</Text>,
    },
    {
      title: '描述',
      dataIndex: 'desc',
      key: 'desc',
      render: (v) => v || '-',
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      key: 'enabled',
      render: (enabled) => (
        <Tag color={enabled !== false ? 'success' : 'default'}>
          {enabled !== false ? '调度中' : '已暂停'}
        </Tag>
      ),
    },
    {
      title: '操作',
      key: 'action',
      render: (_, record) => (
        <Popconfirm
          title="确认删除该定时调度？"
          onConfirm={() => handleDeleteCronTrigger(record.id || record.cron_id || record.name)}
        >
          <Button type="link" danger size="small" icon={<DeleteOutlined />}>
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ];

  const generalColumns: ColumnsType<any> = [
    {
      title: 'Webhook 名称',
      dataIndex: 'name',
      key: 'name',
      render: (v) => <Text strong>{v}</Text>,
    },
    {
      title: 'Webhook 触发地址',
      key: 'url',
      render: (_, record) => {
        const url = `${origin}/api/aslan/workflow/v4/generalhook/${encodeURIComponent(workflowName)}/${encodeURIComponent(record.name)}/webhook`;
        return (
          <Space>
            <Text ellipsis style={{ maxWidth: 280 }} copyable={{ text: url }}>
              {url}
            </Text>
            <Button
              type="link"
              size="small"
              icon={<CopyOutlined />}
              onClick={() => copyToClipboard(url, '通用 Webhook 地址')}
            >
              复制
            </Button>
          </Space>
        );
      },
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      key: 'enabled',
      render: (enabled) => (
        <Tag color={enabled !== false ? 'success' : 'default'}>
          {enabled !== false ? '有效' : '禁用'}
        </Tag>
      ),
    },
    {
      title: '操作',
      key: 'action',
      render: (_, record) => (
        <Popconfirm
          title="确认删除该通用 Webhook？"
          onConfirm={() => handleDeleteGeneralHook(record.name)}
        >
          <Button type="link" danger size="small" icon={<DeleteOutlined />}>
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ];

  return (
    <Drawer
      title={
        <Space>
          <ThunderboltOutlined style={{ color: '#fa8c16' }} />
          <span>工作流触发器配置 - {workflowName} {projectName ? `(${projectName})` : ''}</span>
        </Space>
      }
      open={open}
      onClose={onClose}
      size={780}
      extra={
        <Button icon={<ReloadOutlined />} onClick={loadAllTriggers} loading={loading}>
          刷新
        </Button>
      }
    >
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'git',
            label: (
              <span>
                <BranchesOutlined /> Git Webhook
              </span>
            ),
            children: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <Alert
                  type="info"
                  showIcon
                  title="Git 代码源事件触发"
                  description="在代码仓库发生 Push、Pull Request、Tag 创建等事件时自动调度当前流水线。"
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => {
                      gitForm.resetFields();
                      setGitModalOpen(true);
                    }}
                  >
                    添加 Git Webhook
                  </Button>
                </div>
                <Table
                  dataSource={gitWebhooks}
                  columns={gitColumns}
                  rowKey={(r, idx) => r.name || String(idx)}
                  loading={loading}
                  pagination={false}
                />
              </div>
            ),
          },
          {
            key: 'cron',
            label: (
              <span>
                <ClockCircleOutlined /> 定时调度
              </span>
            ),
            children: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <Alert
                  type="info"
                  showIcon
                  title="CRON 表达式定时触发"
                  description="按预设时间周期或定时点（如每日定时夜间打包、周末集成回归）自动触发运行。"
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => {
                      cronForm.resetFields();
                      setCronModalOpen(true);
                    }}
                  >
                    添加定时调度
                  </Button>
                </div>
                <Table
                  dataSource={cronTriggers}
                  columns={cronColumns}
                  rowKey={(r, idx) => r.id || String(idx)}
                  loading={loading}
                  pagination={false}
                />
              </div>
            ),
          },
          {
            key: 'general',
            label: (
              <span>
                <ApiOutlined /> 通用 Webhook
              </span>
            ),
            children: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <Alert
                  type="info"
                  showIcon
                  title="通用 HTTP Webhook 触发"
                  description="外部 CI/CD 平台或自定义脚本通过发送 HTTP POST 请求快速调用工作流。"
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => {
                      generalForm.resetFields();
                      setGeneralModalOpen(true);
                    }}
                  >
                    创建通用 Webhook
                  </Button>
                </div>
                <Table
                  dataSource={generalHooks}
                  columns={generalColumns}
                  rowKey={(r, idx) => r.name || String(idx)}
                  loading={loading}
                  pagination={false}
                />
              </div>
            ),
          },
          {
            key: 'integration',
            label: (
              <span>
                <LinkOutlined /> 项目管理 Webhook
              </span>
            ),
            children: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <Alert
                  type="info"
                  showIcon
                  title="Jira / 飞书项目状态流转反向触发"
                  description="在项目协同管理平台中配置 Webhook 回调地址，当工作项状态变为已就绪或待测试时自动触发交付流水线。"
                />

                {/* Jira Card */}
                <Card title="Jira Webhook 回调配置" variant="borderless" style={{ background: '#fafafa' }}>
                  <Paragraph type="secondary">
                    将以下地址配置在 Jira 系统后台的 Webhook 监听器中（Events: issue_updated）。
                  </Paragraph>
                  <Space.Compact block style={{ width: '100%' }}>
                    <Input
                      value={jiraWebhookUrl}
                      readOnly
                      style={{ width: 'calc(100% - 100px)' }}
                    />
                    <Button
                      type="primary"
                      ghost
                      icon={<CopyOutlined />}
                      onClick={() => copyToClipboard(jiraWebhookUrl, 'Jira Webhook 地址')}
                    >
                      复制地址
                    </Button>
                  </Space.Compact>
                </Card>

                {/* Meego Card */}
                <Card title="飞书项目 (Meego) Webhook 回调配置" variant="borderless" style={{ background: '#fafafa' }}>
                  <Paragraph type="secondary">
                    将以下地址填入飞书项目空间配置中的 Webhook 规则或自动化流程节点。
                  </Paragraph>
                  <Space.Compact block style={{ width: '100%' }}>
                    <Input
                      value={meegoWebhookUrl}
                      readOnly
                      style={{ width: 'calc(100% - 100px)' }}
                    />
                    <Button
                      type="primary"
                      ghost
                      icon={<CopyOutlined />}
                      onClick={() => copyToClipboard(meegoWebhookUrl, '飞书项目 Webhook 地址')}
                    >
                      复制地址
                    </Button>
                  </Space.Compact>
                </Card>
              </div>
            ),
          },
        ]}
      />

      {/* Git Webhook Modal */}
      <Modal
        title="添加 Git Webhook 触发器"
        open={gitModalOpen}
        onOk={() => gitForm.submit()}
        onCancel={() => setGitModalOpen(false)}
        confirmLoading={submittingGit}
      >
        <Form form={gitForm} layout="vertical" onFinish={handleCreateGitWebhook} initialValues={{ enabled: true, events: ['push'] }}>
          <Form.Item name="name" label="触发器名称" rules={[{ required: true, message: '请输入触发器名称' }]}>
            <Input placeholder="例如: pr-merge-trigger" />
          </Form.Item>
          <Form.Item name="repo" label="代码库名称" rules={[{ required: true, message: '请输入关联代码仓库' }]}>
            <Input placeholder="例如: frontend-repo" />
          </Form.Item>
          <Form.Item name="branch" label="目标分支" rules={[{ required: true, message: '请输入目标分支' }]}>
            <Input placeholder="例如: main 或 release/*" />
          </Form.Item>
          <Form.Item name="events" label="触发事件">
            <Select
              mode="multiple"
              placeholder="选择触发事件"
              options={[
                { label: 'Push 代码提交', value: 'push' },
                { label: 'Pull Request 创建/更新', value: 'pull_request' },
                { label: 'Tag 标签创建', value: 'tag' },
              ]}
            />
          </Form.Item>
          <Form.Item name="enabled" label="启用状态" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      {/* Cron Trigger Modal */}
      <Modal
        title="添加定时调度触发器"
        open={cronModalOpen}
        onOk={() => cronForm.submit()}
        onCancel={() => setCronModalOpen(false)}
        confirmLoading={submittingCron}
      >
        <Form form={cronForm} layout="vertical" onFinish={handleCreateCronTrigger} initialValues={{ enabled: true, cron: '0 2 * * *' }}>
          <Form.Item
            name="cron"
            label="CRON 调度表达式 (分 时 日 月 周)"
            rules={[{ required: true, message: '请输入有效 CRON 表达式' }]}
            extra="例如: 0 2 * * * (每天凌晨 2 点) 或 0 0 * * 1-5 (工作日午夜)"
          >
            <Input placeholder="0 2 * * *" />
          </Form.Item>
          <Form.Item name="desc" label="调度说明">
            <Input placeholder="例如: 每日凌晨自动化回归" />
          </Form.Item>
          <Form.Item name="enabled" label="启用状态" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      {/* General Webhook Modal */}
      <Modal
        title="创建通用 Webhook"
        open={generalModalOpen}
        onOk={() => generalForm.submit()}
        onCancel={() => setGeneralModalOpen(false)}
        confirmLoading={submittingGeneral}
      >
        <Form form={generalForm} layout="vertical" onFinish={handleCreateGeneralHook} initialValues={{ enabled: true }}>
          <Form.Item name="name" label="Webhook 名称" rules={[{ required: true, message: '请输入 Webhook 名称' }]}>
            <Input placeholder="例如: external-ci-trigger" />
          </Form.Item>
          <Form.Item name="desc" label="用途描述">
            <Input placeholder="例如: 供外部系统调度" />
          </Form.Item>
          <Form.Item name="enabled" label="启用状态" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </Drawer>
  );
};

export default WorkflowTriggerConfigDrawer;
