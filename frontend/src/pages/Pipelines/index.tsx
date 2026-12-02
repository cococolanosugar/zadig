import React, { useState, useEffect, useCallback } from 'react';
import {
  Row,
  Col,
  Card,
  Button,
  Space,
  Tag,
  Typography,
  Modal,
  Input,
  Popconfirm,
  Tabs,
  Empty,
  Badge,
  Checkbox,
  Select,
  Form,
  Popover,
} from 'antd';
import {
  BranchesOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  DeleteOutlined,
  EditOutlined,
  AppstoreOutlined,
  HistoryOutlined,
  SyncOutlined,
  StarFilled,
  CopyOutlined,
  ThunderboltOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';
import { useParams, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { load as yamlLoad } from 'js-yaml';
import { useProjectStore } from '../../stores/project';
import {
  workflowApi,
  type WorkflowV4Item,
  type WorkflowTaskPreview,
  type WorkflowViewDetail,
} from '../../api/workflow';
import templateApi from '../../api/template';
import environmentApi from '../../api/environment';
import WorkflowCanvas from '../../components/WorkflowDAG/WorkflowCanvas';
import WorkflowTriggerModal from '../../components/WorkflowDAG/WorkflowTriggerModal';
import WorkflowTriggerConfigDrawer from '../../components/WorkflowDAG/WorkflowTriggerConfigDrawer';
import { WorkflowTemplateModal } from './WorkflowTemplateModal';
import { feedback } from '../../utils/feedback';

const { Title, Text } = Typography;

export const PipelinesPage: React.FC = () => {
  const { projectName } = useParams<{ projectName?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { currentProject, projects } = useProjectStore();
  const activeProject = projectName || currentProject;

  const isCreateRoute = location.pathname.endsWith('/custom/create');
  const isGlobalRoute = location.pathname.startsWith('/v1/releaseWorkflow') || location.pathname === '/v1/pipelines';
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>(projectName || 'all');
  const [globalReleaseMode, setGlobalReleaseMode] = useState<boolean>(() => location.pathname.startsWith('/v1/releaseWorkflow'));
  const [globalSearchKeyword, setGlobalSearchKeyword] = useState<string>('');

  const [workflows, setWorkflows] = useState<WorkflowV4Item[]>([]);
  const [activeWorkflow, setActiveWorkflow] = useState<WorkflowV4Item | null>(null);
  const [activeTab, setActiveTab] = useState<'list' | 'tasks' | 'dag'>('list');
  const [loading, setLoading] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);

  // 任务历史（对齐旧版全局工作流任务列表与实时 SSE 订阅 /api/aslan/workflow/sse/workflowTasks/running & pending）
  const [tasks, setTasks] = useState<WorkflowTaskPreview[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [runningTasksSSE, setRunningTasksSSE] = useState<WorkflowTaskPreview[]>([]);
  const [pendingTasksSSE, setPendingTasksSSE] = useState<WorkflowTaskPreview[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [selectedTaskWorkflow, setSelectedTaskWorkflow] = useState<string>('all');
  const [taskFilterType, setTaskFilterType] = useState<string>('creator');
  const [taskFilterValues, setTaskFilterValues] = useState<string[]>([]);
  const [taskFilterOptions, setTaskFilterOptions] = useState<Array<{ label: string; value: string }>>([]);
  const [customTaskFields, setCustomTaskFields] = useState<Record<string, unknown>>({
    task_id: 1,
    status: 1,
    duration: 1,
    executor: 1,
    remark: 1,
  });
  const [savingCustomFields, setSavingCustomFields] = useState(false);

  const loadTasks = useCallback(async () => {
    setTasksLoading(true);
    try {
      const res = await workflowApi.getWorkflowTasks({
        pageNum: 1,
        pageSize: 20,
        projectName: isGlobalRoute ? undefined : projectName,
        workflow_name: selectedTaskWorkflow !== 'all' ? selectedTaskWorkflow : undefined,
        queryType: selectedTaskWorkflow !== 'all' && taskFilterValues.length > 0 ? taskFilterType : undefined,
        filters: selectedTaskWorkflow !== 'all' && taskFilterValues.length > 0 ? taskFilterValues.join(',') : undefined,
      });
      setTasks(res.workflow_list || []);
    } catch {
      setTasks([]);
    } finally {
      setTasksLoading(false);
    }
  }, [isGlobalRoute, projectName, selectedTaskWorkflow, taskFilterType, taskFilterValues]);

  useEffect(() => {
    if (activeTab !== 'tasks' || selectedTaskWorkflow === 'all') return;
    const effProj = activeProject || '';
    if (effProj) {
      workflowApi
        .getWorkflowTaskCustomFields(selectedTaskWorkflow, effProj)
        .then((res) => {
          if (res && typeof res === 'object' && !Array.isArray(res)) {
            setCustomTaskFields(res);
          }
        })
        .catch(() => {});
    }
    workflowApi
      .getWorkflowTaskFilters(selectedTaskWorkflow, {
        projectName: effProj,
        queryType: taskFilterType,
      })
      .then((list) => {
        setTaskFilterOptions(
          list.map((item) => ({
            label: item.name || item.key,
            value: item.key,
          }))
        );
      })
      .catch(() => setTaskFilterOptions([]));
  }, [activeTab, selectedTaskWorkflow, taskFilterType, activeProject]);

  const handleToggleCustomField = async (fieldKey: string, checked: boolean) => {
    const next = { ...customTaskFields, [fieldKey]: checked ? 1 : 0 };
    setCustomTaskFields(next);
    if (selectedTaskWorkflow === 'all' || !activeProject) return;
    setSavingCustomFields(true);
    try {
      await workflowApi.setWorkflowTaskCustomFields(selectedTaskWorkflow, activeProject, next);
      feedback.message.success('任务列表展示列已保存');
    } catch {
      feedback.message.error('保存自定义列失败');
    } finally {
      setSavingCustomFields(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'tasks') {
      loadTasks();
    }
  }, [activeTab, loadTasks]);

  // 订阅任务实时 SSE（正在运行与排队中），并在切出或组件卸载时关闭连接
  useEffect(() => {
    if (activeTab !== 'tasks') {
      setSseConnected(false);
      return;
    }

    setSseConnected(true);

    const closeRunning = workflowApi.subscribeRunningWorkflowTasksSSE((list) => {
      setRunningTasksSSE(list || []);
      setTasks((prev) => {
        if (!list || list.length === 0) return prev;
        const runningMap = new Map(list.map((item) => [`${item.workflow_name}-${item.task_id}`, item]));
        return prev.map((t) => {
          const match = runningMap.get(`${t.workflow_name}-${t.task_id}`);
          if (match) {
            return { ...t, status: match.status || 'running' };
          }
          return t;
        });
      });
    });

    const closePending = workflowApi.subscribePendingWorkflowTasksSSE((list) => {
      setPendingTasksSSE(list || []);
      setTasks((prev) => {
        if (!list || list.length === 0) return prev;
        const pendingMap = new Map(list.map((item) => [`${item.workflow_name}-${item.task_id}`, item]));
        return prev.map((t) => {
          const match = pendingMap.get(`${t.workflow_name}-${t.task_id}`);
          if (match) {
            return { ...t, status: match.status || 'waiting' };
          }
          return t;
        });
      });
    });

    return () => {
      closeRunning();
      closePending();
      setSseConnected(false);
    };
  }, [activeTab]);

  // 自定义视图状态管理（对齐后端 /api/aslan/workflow/view CRUD + preset）
  const [viewList, setViewList] = useState<string[]>([]);
  const [selectedView, setSelectedView] = useState<string>('all');
  const [currentViewWorkflows, setCurrentViewWorkflows] = useState<Set<string> | null>(null);

  const [viewModalVisible, setViewModalVisible] = useState(false);
  const [viewModalMode, setViewModalMode] = useState<'create' | 'edit'>('create');
  const [viewFormName, setViewFormName] = useState('');
  const [viewCurrentId, setViewCurrentId] = useState<string | undefined>(undefined);
  const [viewAvailableWorkflows, setViewAvailableWorkflows] = useState<WorkflowViewDetail[]>([]);
  const [viewSelectedWorkflowNames, setViewSelectedWorkflowNames] = useState<string[]>([]);
  const [viewSubmitting, setViewSubmitting] = useState(false);

  const loadViews = useCallback(async () => {
    if (!activeProject || isGlobalRoute) {
      setViewList([]);
      setSelectedView('all');
      setCurrentViewWorkflows(null);
      return;
    }
    try {
      const list = await workflowApi.getWorkflowViews(activeProject);
      setViewList(list || []);
      if (selectedView !== 'all' && !list.includes(selectedView)) {
        setSelectedView('all');
        setCurrentViewWorkflows(null);
      }
    } catch {
      setViewList([]);
    }
  }, [activeProject, isGlobalRoute, selectedView]);

  useEffect(() => {
    loadViews();
  }, [loadViews]);

  const handleSelectView = async (v: string) => {
    setSelectedView(v);
    if (v === 'all' || !activeProject) {
      setCurrentViewWorkflows(null);
      return;
    }
    try {
      const preset = await workflowApi.getWorkflowViewPreset(activeProject, v);
      const enabledSet = new Set(
        (preset.workflows || [])
          .filter((w) => w.enabled)
          .map((w) => w.workflow_name)
      );
      setCurrentViewWorkflows(enabledSet);
    } catch {
      feedback.message.error('加载视图工作流失败');
      setCurrentViewWorkflows(null);
    }
  };

  const handleOpenCreateView = async () => {
    if (!activeProject) return;
    setViewModalMode('create');
    setViewFormName('');
    setViewCurrentId(undefined);
    setViewSubmitting(false);
    try {
      const preset = await workflowApi.getWorkflowViewPreset(activeProject, '');
      setViewAvailableWorkflows(preset.workflows || []);
      setViewSelectedWorkflowNames([]);
      setViewModalVisible(true);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '获取工作流预设失败';
      feedback.message.error(msg);
    }
  };

  const handleOpenEditView = async () => {
    if (!activeProject || selectedView === 'all') return;
    setViewModalMode('edit');
    setViewFormName(selectedView);
    setViewSubmitting(false);
    try {
      const preset = await workflowApi.getWorkflowViewPreset(activeProject, selectedView);
      setViewCurrentId(preset.id);
      setViewAvailableWorkflows(preset.workflows || []);
      const checked = (preset.workflows || []).filter((w) => w.enabled).map((w) => w.workflow_name);
      setViewSelectedWorkflowNames(checked);
      setViewModalVisible(true);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '获取视图详情失败';
      feedback.message.error(msg);
    }
  };

  const handleDeleteView = async () => {
    if (!activeProject || selectedView === 'all') return;
    try {
      await workflowApi.deleteWorkflowView(activeProject, selectedView);
      feedback.message.success(`视图 [${selectedView}] 删除成功`);
      setSelectedView('all');
      setCurrentViewWorkflows(null);
      await loadViews();
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '删除视图失败';
      feedback.message.error(msg);
    }
  };

  const handleSaveView = async () => {
    if (!viewFormName.trim()) {
      feedback.message.warning('请输入视图名称');
      return;
    }
    if (!activeProject) return;

    setViewSubmitting(true);
    const workflowsPayload: WorkflowViewDetail[] = viewAvailableWorkflows.map((w) => ({
      workflow_name: w.workflow_name,
      workflow_type: w.workflow_type,
      workflow_display_name: w.workflow_display_name,
      enabled: viewSelectedWorkflowNames.includes(w.workflow_name),
    }));

    try {
      if (viewModalMode === 'create') {
        await workflowApi.createWorkflowView({
          name: viewFormName.trim(),
          project_name: activeProject,
          workflows: workflowsPayload,
        });
        feedback.message.success('创建视图成功');
      } else {
        await workflowApi.updateWorkflowView({
          id: viewCurrentId,
          name: viewFormName.trim(),
          project_name: activeProject,
          workflows: workflowsPayload,
        });
        feedback.message.success('更新视图成功');
      }
      setViewModalVisible(false);
      await loadViews();
      await handleSelectView(viewFormName.trim());
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '保存视图失败';
      feedback.message.error(msg);
    } finally {
      setViewSubmitting(false);
    }
  };

  // Trigger Modal
  const [triggerModalVisible, setTriggerModalVisible] = useState(false);
  const [triggerWorkflowName, setTriggerWorkflowName] = useState('');

  // Trigger Config Drawer
  const [triggerConfigDrawerOpen, setTriggerConfigDrawerOpen] = useState(false);
  const [triggerConfigWorkflowName, setTriggerConfigWorkflowName] = useState('');

  // Copy Workflow Modal
  const [copyModalVisible, setCopyModalVisible] = useState(false);
  const [copyingWorkflow, setCopyingWorkflow] = useState<WorkflowV4Item | null>(null);
  const [copyForm] = Form.useForm();
  const [copySubmitting, setCopySubmitting] = useState(false);

  // Auto Generate Workflow by Env Modal
  const [autoGenModalVisible, setAutoGenModalVisible] = useState(false);
  const [autoGenEnvName, setAutoGenEnvName] = useState('');
  const [autoGenLoading, setAutoGenLoading] = useState(false);
  const [availableEnvs, setAvailableEnvs] = useState<Array<{ name: string; alias?: string }>>([]);

  // Create Modal
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [newWorkflowName, setNewWorkflowName] = useState('');
  const [newWorkflowDesc, setNewWorkflowDesc] = useState('');

  const loadWorkflows = useCallback(async () => {
    setLoading(true);
    try {
      const list = globalReleaseMode
        ? await workflowApi.getGlobalReleaseWorkflows(globalSearchKeyword.trim() || undefined).catch(() => workflowApi.getWorkflows(activeProject || ''))
        : await workflowApi.getWorkflows(activeProject || '');
      const normalized = Array.isArray(list) ? list : [];
      setWorkflows(normalized);
      if (!isCreateRoute) {
        setActiveWorkflow(normalized.length > 0 ? normalized[0] : null);
      }
    } catch {
      setWorkflows([]);
      setActiveWorkflow(null);
      feedback.message.error('获取工作流列表失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  }, [activeProject, isCreateRoute, globalReleaseMode, globalSearchKeyword]);

  useEffect(() => {
    loadWorkflows();
  }, [loadWorkflows]);

  useEffect(() => {
    if (!isCreateRoute) return;

    const templateId = searchParams.get('id') || '';
    const templateBinding = searchParams.get('templateBinding') === 'true';
    const projectFromQuery = searchParams.get('projectName') || activeProject || 'default';

    let cancelled = false;
    setActiveTab('dag');

    const initBlank = () => {
      if (cancelled) return;
      setActiveWorkflow({
        name: '',
        project: projectFromQuery,
        description: '',
        stages: [],
      });
    };

    const initFromTemplate = async () => {
      try {
        const [yamlText, listRes] = await Promise.all([
          templateApi.getWorkflowTemplateDetail(templateId, projectFromQuery),
          templateApi.getWorkflowTemplates({
            excludeBuildIn: false,
            projectName: projectFromQuery,
          }),
        ]);
        const parsed = yamlLoad(yamlText) as Partial<WorkflowV4Item> & {
          template_name?: string;
          stages?: WorkflowV4Item['stages'];
        };
        const templateName = parsed.template_name || '';
        const i18n = (listRes.build_in_workflow_template_i18ns || []).find(
          (item) => item.name_key === templateName
        );
        const stages = (parsed.stages || []).map((stage) => {
          const stageI18n = i18n?.stages?.find((s) => s.key === stage.name);
          return stageI18n ? { ...stage, name: stageI18n.name_zh } : stage;
        });
        if (cancelled) return;
        setActiveWorkflow({
          name: '',
          project: projectFromQuery,
          display_name: i18n?.name_zh || parsed.display_name || '',
          description: i18n?.description_zh || parsed.description || '',
          stages,
          params: parsed.params,
          template_binding: templateBinding
            ? {
                enabled: true,
                template_id: templateId,
                template_name: templateName,
                base_version: 0,
              }
            : undefined,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '加载工作流模板失败';
        feedback.message.error(msg);
        initBlank();
      }
    };

    if (templateId) {
      void initFromTemplate();
    } else {
      initBlank();
    }

    return () => {
      cancelled = true;
    };
  }, [isCreateRoute, activeProject, searchParams]);

  const handleOpenTrigger = (name: string) => {
    setTriggerWorkflowName(name);
    setTriggerModalVisible(true);
  };

  const handleOpenTriggerConfig = (name: string) => {
    setTriggerConfigWorkflowName(name);
    setTriggerConfigDrawerOpen(true);
  };

  const handleOpenCopy = (record: WorkflowV4Item) => {
    setCopyingWorkflow(record);
    copyForm.setFieldsValue({
      name: `${record.name}-copy`,
      display_name: `${record.display_name || record.name}-副本`,
    });
    setCopyModalVisible(true);
  };

  const handleConfirmCopy = async (values: { name: string; display_name: string }) => {
    if (!copyingWorkflow || !activeProject) return;
    setCopySubmitting(true);
    try {
      const orig = await workflowApi.getWorkflow(copyingWorkflow.name, activeProject);
      if (!orig) throw new Error('未能获取原始工作流配置');
      const clonePayload: any = {
        ...orig,
        name: values.name.trim(),
        display_name: values.display_name.trim(),
        project: activeProject,
      };
      delete clonePayload.id;
      delete clonePayload._id;
      await workflowApi.createWorkflow(clonePayload);
      feedback.message.success(`工作流 [${values.display_name}] 复制成功`);
      setCopyModalVisible(false);
      copyForm.resetFields();
      await loadWorkflows();
    } catch (err: any) {
      feedback.message.error(err?.message || '复制工作流失败');
    } finally {
      setCopySubmitting(false);
    }
  };

  const handleOpenAutoGen = async () => {
    if (!activeProject) return;
    try {
      const envs: any = await environmentApi.getEnvironments(activeProject);
      const list = Array.isArray(envs) ? envs : [];
      setAvailableEnvs(list);
      if (list.length > 0) {
        setAutoGenEnvName(list[0].name);
      }
      setAutoGenModalVisible(true);
    } catch (err: any) {
      feedback.message.error(err?.message || '获取项目环境失败');
    }
  };

  const handleConfirmAutoGen = async () => {
    if (!activeProject || !autoGenEnvName) {
      feedback.message.warning('请选择目标环境');
      return;
    }
    setAutoGenLoading(true);
    try {
      await workflowApi.autoGenerateWorkflow(activeProject, autoGenEnvName);
      feedback.message.success(`已根据环境 [${autoGenEnvName}] 自动生成交付工作流！`);
      setAutoGenModalVisible(false);
      await loadWorkflows();
    } catch (err: any) {
      feedback.message.error(err?.message || '自动生成工作流失败');
    } finally {
      setAutoGenLoading(false);
    }
  };

  const handleOpenDAG = (wf: WorkflowV4Item) => {
    setActiveWorkflow(wf);
    setActiveTab('dag');
  };

  const handleDelete = async (name: string) => {
    try {
      if (activeProject) {
        await workflowApi.deleteWorkflow(name, activeProject);
      }
      setWorkflows(workflows.filter((w) => w.name !== name));
      feedback.message.success(`工作流 ${name} 已删除`);
    } catch {
      // Handled
    }
  };

  const handleCreateWorkflow = async () => {
    if (!newWorkflowName.trim()) {
      feedback.message.warning('请输入工作流名称');
      return;
    }

    const newWf: WorkflowV4Item = {
      name: newWorkflowName.trim(),
      project: activeProject || 'default',
      description: newWorkflowDesc.trim() || '自定义 V4 流水线',
      stages: [
        {
          name: 'Stage-1',
          jobs: [
            {
              name: 'build-job',
              type: 'zadig-build',
              spec: {},
            },
          ],
        },
      ],
    };

    try {
      if (activeProject) {
        await workflowApi.createWorkflow(newWf);
      }
      setWorkflows([...workflows, newWf]);
      setActiveWorkflow(newWf);
      setCreateModalVisible(false);
      setNewWorkflowName('');
      setNewWorkflowDesc('');
      feedback.message.success(`工作流 ${newWf.name} 创建成功`);
      setActiveTab('dag');
    } catch {
      // Handled
    }
  };

  const toggleFavorite = async (record: WorkflowV4Item) => {
    if (!activeProject && !record.project) return;
    try {
      if (record.isFavorite) {
        await workflowApi.deleteFavorite(record.project || activeProject || '', record.name);
      } else {
        await workflowApi.addFavorite(record.project || activeProject || '', record.name);
      }
      const target = workflows.find((w) => w.name === record.name);
      if (target) target.isFavorite = !record.isFavorite;
      setWorkflows([...workflows]);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || '收藏操作失败';
      feedback.message.error(msg);
    }
  };

  const columns: ProColumns<WorkflowV4Item>[] = [
    {
      title: '',
      key: 'favorite',
      width: 44,
      render: (_, record) => (
        <StarFilled
          style={{
            color: record.isFavorite ? '#faad14' : '#d9d9d9',
            fontSize: 16,
            cursor: 'pointer',
          }}
          onClick={() => toggleFavorite(record)}
        />
      ),
    },
    {
      title: '工作流名称',
      dataIndex: 'name',
      key: 'name',
      render: (_, record) => (
        <Space orientation="horizontal">
          <BranchesOutlined style={{ color: '#0066ff' }} />
          <Text strong>{record.display_name || record.name}</Text>
        </Space>
      ),
    },
    {
      title: '最近任务',
      key: 'recent_task',
      width: 140,
      render: (_, record) => {
        const recent = record.recentTasks?.[0];
        if (!recent) return <Text type="secondary">从未运行</Text>;
        const map: Record<string, { color: string; text: string }> = {
          passed: { color: 'success', text: '成功' },
          running: { color: 'processing', text: '执行中' },
          failed: { color: 'error', text: '失败' },
          waiting: { color: 'warning', text: '等待审批' },
          wait_for_approval: { color: 'warning', text: '等待审批' },
          pause: { color: 'warning', text: '挂起' },
          cancelled: { color: 'default', text: '已取消' },
          timeout: { color: 'error', text: '超时' },
        };
        const m = map[String(recent.status)] || { color: 'default', text: String(recent.status) };
        const projectKey = record.project || activeProject || '';
        return (
          <Button
            type="link"
            size="small"
            style={{ padding: 0 }}
            onClick={() =>
              navigate(
                projectKey
                  ? `/v1/projects/detail/${encodeURIComponent(projectKey)}/pipelines/custom/${encodeURIComponent(record.name)}/${recent.task_id}`
                  : `/v1/pipelines/${record.name}/task/${recent.task_id}`
              )
            }
          >
            <Tag color={m.color} style={{ margin: 0 }}>
              #{recent.task_id} {m.text}
            </Tag>
          </Button>
        );
      },
    },
    {
      title: '包含 Stage 阶段',
      dataIndex: 'stages',
      key: 'stages',
      render: (_, record) => (
        <Space orientation="horizontal" size={4} wrap>
          {record.stages?.map((s) => (
            <Tag key={s.name} color="geekblue">
              {s.name} ({s.jobs?.length || 0} jobs)
            </Tag>
          ))}
        </Space>
      ),
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
    },
    {
      title: '操作',
      valueType: 'option',
      key: 'option',
      render: (_, record) => [
        <Button
          key="run"
          type="link"
          icon={<PlayCircleOutlined />}
          onClick={() => handleOpenTrigger(record.name)}
        >
          执行
        </Button>,
        <Button
          key="dag"
          type="link"
          icon={<EditOutlined />}
          onClick={() => handleOpenDAG(record)}
        >
          编排画布
        </Button>,
        <Button
          key="trigger"
          type="link"
          icon={<ThunderboltOutlined />}
          onClick={() => handleOpenTriggerConfig(record.name)}
        >
          触发器
        </Button>,
        <Button
          key="copy"
          type="link"
          icon={<CopyOutlined />}
          onClick={() => handleOpenCopy(record)}
        >
          复制
        </Button>,
        <Popconfirm
          key="delete"
          title="确定删除该工作流？"
          onConfirm={() => handleDelete(record.name)}
          okText="删除"
          cancelText="取消"
        >
          <Button type="link" danger icon={<DeleteOutlined />}>
            删除
          </Button>
        </Popconfirm>,
      ],
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Header */}
      <Card variant="borderless" styles={{ body: { padding: '16px 24px' } }} style={{ borderRadius: 8 }}>
        <Row justify="space-between" align="middle">
          <Col>
            <Space orientation="horizontal" size="middle">
              <BranchesOutlined style={{ fontSize: 20, color: '#0066ff' }} />
              <div>
                <Title level={4} style={{ margin: 0 }}>
                  工作流 V4 编排与调度
                </Title>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  所属项目: <Tag color="blue">{activeProject || '全局工作区'}</Tag>
                </Text>
              </div>
            </Space>
          </Col>
          <Col>
            <Space orientation="horizontal">
              {activeProject && !isGlobalRoute && (
                <Button
                  icon={<SyncOutlined />}
                  onClick={handleOpenAutoGen}
                >
                  按环境自动生成
                </Button>
              )}
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => {
                  if (activeProject && !isGlobalRoute) {
                    setTemplateModalOpen(true);
                  } else {
                    setCreateModalVisible(true);
                  }
                }}
              >
                新建工作流
              </Button>
            </Space>
          </Col>
        </Row>
      </Card>

      {/* Main Tabs */}
      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as 'list' | 'tasks' | 'dag')}
        items={[
          {
            key: 'list',
            label: (
              <span>
                <AppstoreOutlined /> 工作流列表
              </span>
            ),
            children: (
              <div>
                {isGlobalRoute && (
                  <div style={{ marginBottom: 12 }}>
                    <Tabs
                      activeKey={selectedProjectFilter}
                      onChange={(k) => setSelectedProjectFilter(k)}
                      items={[
                        { key: 'all', label: '所有' },
                        ...projects.map((p) => {
                          const pName = p.name || p.product_name || '';
                          return { key: pName, label: p.alias || pName };
                        }),
                      ]}
                    />
                  </div>
                )}
                {!isGlobalRoute && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 12,
                      borderBottom: '1px solid #f0f0f0',
                      paddingBottom: 4,
                    }}
                  >
                    <Tabs
                      activeKey={selectedView}
                      onChange={handleSelectView}
                      style={{ marginBottom: 0, flex: 1 }}
                      items={[
                        { key: 'all', label: '全部工作流' },
                        ...viewList.map((v) => ({ key: v, label: v })),
                      ]}
                    />
                    <Space style={{ marginLeft: 16 }}>
                      {selectedView !== 'all' && (
                        <>
                          <Button size="small" icon={<EditOutlined />} onClick={handleOpenEditView}>
                            编辑视图
                          </Button>
                          <Popconfirm
                            title={`确定删除自定义视图 [${selectedView}]？`}
                            onConfirm={handleDeleteView}
                            okText="删除"
                            cancelText="取消"
                          >
                            <Button size="small" danger icon={<DeleteOutlined />}>
                              删除视图
                            </Button>
                          </Popconfirm>
                        </>
                      )}
                      <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={handleOpenCreateView}>
                        新建视图
                      </Button>
                    </Space>
                  </div>
                )}
                <ProTable<WorkflowV4Item>
                  rowKey="name"
                  search={false}
                  options={{ density: false, fullScreen: true, reload: true, setting: false }}
                  loading={loading}
                  toolBarRender={() => [
                    globalReleaseMode && (
                      <Input.Search
                        key="global-kw"
                        size="small"
                        allowClear
                        placeholder="检索全局发布工作流"
                        style={{ width: 200 }}
                        value={globalSearchKeyword}
                        onChange={(e) => setGlobalSearchKeyword(e.target.value)}
                        onSearch={() => void loadWorkflows()}
                      />
                    ),
                    <Button
                      key="global-release-toggle"
                      size="small"
                      type={globalReleaseMode ? 'primary' : 'default'}
                      onClick={() => setGlobalReleaseMode(!globalReleaseMode)}
                    >
                      {globalReleaseMode ? '全局发布工作流 (已启用)' : '全局发布工作流'}
                    </Button>,
                    <Button
                      key="fav-filter"
                      size="small"
                      type={favoriteOnly ? 'primary' : 'default'}
                      icon={<StarFilled style={{ color: favoriteOnly ? '#faad14' : undefined }} />}
                      onClick={() => setFavoriteOnly(!favoriteOnly)}
                    >
                      仅看收藏
                    </Button>,
                  ].filter(Boolean)}
                  dataSource={workflows.filter((w) => {
                    if (favoriteOnly && !w.isFavorite) return false;
                    if (isGlobalRoute && selectedProjectFilter !== 'all') {
                      return (w.project || (w as any).project_name) === selectedProjectFilter;
                    }
                    if (selectedView !== 'all' && currentViewWorkflows) {
                      return currentViewWorkflows.has(w.name);
                    }
                    return true;
                  })}
                  columns={columns}
                  cardBordered={false}
                  pagination={{ pageSize: 10 }}
                />
              </div>
            ),
          },
          {
            key: 'tasks',
            label: (
              <span>
                <HistoryOutlined /> 任务历史
              </span>
            ),
            children: (
              <ProTable<WorkflowTaskPreview>
                rowKey={(r) => `${r.workflow_name}-${r.task_id}`}
                search={false}
                options={{ density: false, fullScreen: true, reload: true, setting: false }}
                loading={tasksLoading}
                dataSource={tasks}
                toolBarRender={() => [
                  <Space key="task-filters" size={8} wrap>
                    <Select
                      size="small"
                      value={selectedTaskWorkflow}
                      onChange={(val) => {
                        setSelectedTaskWorkflow(val);
                        setTaskFilterValues([]);
                      }}
                      style={{ width: 180 }}
                      options={[
                        { label: '全部工作流', value: 'all' },
                        ...workflows.map((w) => ({
                          label: w.display_name || w.name,
                          value: w.name,
                        })),
                      ]}
                    />
                    {selectedTaskWorkflow !== 'all' && (
                      <>
                        <Select
                          size="small"
                          value={taskFilterType}
                          onChange={(val) => {
                            setTaskFilterType(val);
                            setTaskFilterValues([]);
                          }}
                          style={{ width: 110 }}
                          options={[
                            { label: '触发人', value: 'creator' },
                            { label: '任务状态', value: 'status' },
                            { label: '服务名称', value: 'serviceName' },
                          ]}
                        />
                        <Select
                          size="small"
                          mode="multiple"
                          allowClear
                          placeholder="按条件筛选"
                          value={taskFilterValues}
                          onChange={(vals) => setTaskFilterValues(vals)}
                          options={taskFilterOptions}
                          style={{ minWidth: 160 }}
                        />
                        <Popover
                          trigger="click"
                          title="自定义任务列表显示列"
                          content={
                            <Space orientation="vertical" size={6}>
                              {[
                                { key: 'status', label: '状态' },
                                { key: 'remark', label: '备注' },
                                { key: 'executor', label: '触发人' },
                                { key: 'duration', label: '持续时间' },
                              ].map((col) => (
                                <Checkbox
                                  key={col.key}
                                  disabled={savingCustomFields}
                                  checked={customTaskFields[col.key] !== 0}
                                  onChange={(e) => void handleToggleCustomField(col.key, e.target.checked)}
                                >
                                  {col.label}
                                </Checkbox>
                              ))}
                            </Space>
                          }
                        >
                          <Button size="small" icon={<SettingOutlined />}>
                            自定义列
                          </Button>
                        </Popover>
                      </>
                    )}
                  </Space>,
                  <Space key="sse-status" size="middle" style={{ marginRight: 8 }}>
                    <Badge
                      status={sseConnected ? 'processing' : 'default'}
                      text={`SSE 实时同步: ${sseConnected ? '已连接' : '未连接'}`}
                    />
                    <Tag color="processing">正在执行: {runningTasksSSE.length}</Tag>
                    <Tag color="warning">排队中: {pendingTasksSSE.length}</Tag>
                  </Space>,
                  <Button key="refresh" icon={<SyncOutlined />} onClick={loadTasks}>
                    刷新
                  </Button>,
                ]}
                columns={[
                  {
                    title: '工作流',
                    dataIndex: 'workflow_display_name',
                    key: 'workflow_name',
                    render: (_, record) => {
                      const projectKey = record.project_name || activeProject || '';
                      return (
                        <Space orientation="horizontal">
                          <BranchesOutlined style={{ color: '#0066ff' }} />
                          <Button
                            type="link"
                            style={{ padding: 0, fontWeight: 600 }}
                            onClick={() =>
                              navigate(
                                projectKey
                                  ? `/v1/projects/detail/${encodeURIComponent(projectKey)}/pipelines/custom/${encodeURIComponent(record.workflow_name)}/${record.task_id}`
                                  : `/v1/pipelines/${record.workflow_name}/task/${record.task_id}`
                              )
                            }
                          >
                            {record.workflow_display_name || record.workflow_name} #{record.task_id}
                          </Button>
                        </Space>
                      );
                    },
                  },
                  {
                    title: '所属项目',
                    dataIndex: 'project_name',
                    key: 'project_name',
                    render: (p) => <Tag color="blue">{String(p || '-')}</Tag>,
                  },
                  ...(selectedTaskWorkflow === 'all' || customTaskFields.status !== 0
                    ? [
                        {
                          title: '状态',
                          dataIndex: 'status',
                          key: 'status',
                          render: (s: unknown) => {
                            const map: Record<string, { color: string; text: string }> = {
                              passed: { color: 'success', text: '成功' },
                              running: { color: 'processing', text: '执行中' },
                              failed: { color: 'error', text: '失败' },
                              waiting: { color: 'warning', text: '等待审批' },
                              wait_for_approval: { color: 'warning', text: '等待审批' },
                              pause: { color: 'warning', text: '挂起' },
                              cancelled: { color: 'default', text: '已取消' },
                              timeout: { color: 'error', text: '超时' },
                            };
                            const m = map[String(s)] || { color: 'default', text: String(s || '未知') };
                            return <Tag color={m.color}>{m.text}</Tag>;
                          },
                        },
                      ]
                    : []),
                  ...(selectedTaskWorkflow === 'all' || customTaskFields.remark !== 0
                    ? [
                        {
                          title: '备注',
                          dataIndex: 'remark',
                          key: 'remark',
                          ellipsis: true,
                          render: (r: unknown) =>
                            r ? (
                              <Text type="secondary">{String(r)}</Text>
                            ) : (
                              <Text type="secondary">-</Text>
                            ),
                        },
                      ]
                    : []),
                  ...(selectedTaskWorkflow === 'all' || customTaskFields.executor !== 0
                    ? [
                        {
                          title: '触发人',
                          dataIndex: 'task_creator',
                          key: 'task_creator',
                          render: (c: unknown) => <Text type="secondary">{String(c || '-')}</Text>,
                        },
                      ]
                    : []),
                  {
                    title: '创建时间',
                    dataIndex: 'create_time',
                    key: 'create_time',
                    render: (t) => (t ? new Date(Number(t) * 1000).toLocaleString() : '-'),
                  },
                  ...(selectedTaskWorkflow === 'all' || customTaskFields.duration !== 0
                    ? [
                        {
                          title: '持续时间',
                          key: 'duration',
                          width: 110,
                          render: (_: unknown, record: WorkflowTaskPreview) => {
                            if (!record.start_time) return <Text type="secondary">-</Text>;
                            const end = record.end_time || Math.floor(Date.now() / 1000);
                            const sec = Math.max(0, Number(end) - Number(record.start_time));
                            if (sec < 60) return <Text type="secondary">{sec}s</Text>;
                            const m = Math.floor(sec / 60);
                            const s = sec % 60;
                            if (m < 60) return <Text type="secondary">{m}m {s}s</Text>;
                            return (
                              <Text type="secondary">
                                {Math.floor(m / 60)}h {m % 60}m
                              </Text>
                            );
                          },
                        },
                      ]
                    : []),
                  {
                    title: '操作',
                    key: 'action',
                    render: (_, record) => {
                      const projectKey = record.project_name || activeProject || '';
                      return (
                        <Button
                          type="link"
                          size="small"
                          onClick={() =>
                            navigate(
                              projectKey
                                ? `/v1/projects/detail/${encodeURIComponent(projectKey)}/pipelines/custom/${encodeURIComponent(record.workflow_name)}/${record.task_id}`
                                : `/v1/pipelines/${record.workflow_name}/task/${record.task_id}`
                            )
                          }
                        >
                          查看详情
                        </Button>
                      );
                    },
                  },
                ]}
                cardBordered={false}
                pagination={{ pageSize: 10 }}
              />
            ),
          },
          {
            key: 'dag',
            label: (
              <span>
                <BranchesOutlined /> DAG 画布设计器
              </span>
            ),
            children: activeWorkflow ? (
              <WorkflowCanvas
                workflow={activeWorkflow}
                projectName={activeProject || 'default'}
                onSave={async (updated) => {
                  try {
                    // 保存前执行后端 Lint 预检校验（端点 /api/aslan/workflow/v4/lint）
                    try {
                      await workflowApi.lintWorkflow(updated);
                    } catch (lintErr: unknown) {
                      const lintMsg =
                        (lintErr as { response?: { data?: { description?: string; message?: string } } })?.response?.data
                          ?.description ||
                        (lintErr as { response?: { data?: { message?: string } } })?.response?.data?.message ||
                        (lintErr as Error)?.message ||
                        '工作流配置未通过拓扑或参数校验';
                      feedback.message.error(`工作流校验未通过: ${lintMsg}`);
                      return;
                    }

                    const isNew = !workflows.some((w) => w.name === updated.name);
                    if (isNew) {
                      const viewName =
                        searchParams.get('viewName') ||
                        (selectedView !== 'all' ? selectedView : '') ||
                        '';
                      await workflowApi.createWorkflow(updated, {
                        projectName: activeProject || updated.project,
                        viewName,
                      });
                      feedback.message.success(`工作流 [${updated.name}] 创建成功！`);
                      setWorkflows((prev) => [...prev, updated]);
                    } else {
                      await workflowApi.updateWorkflow(updated.name, updated);
                      feedback.message.success(`工作流 [${updated.name}] 编排配置已成功保存！`);
                      setWorkflows((prev) => prev.map((w) => (w.name === updated.name ? updated : w)));
                    }
                    setActiveWorkflow(updated);
                    if (isCreateRoute && activeProject) {
                      setActiveTab('list');
                      void loadWorkflows();
                      navigate(`/v1/projects/detail/${activeProject}/pipelines`);
                    }
                  } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : '保存失败，请检查配置参数';
                    feedback.message.error(`保存工作流失败: ${msg}`);
                    throw err;
                  }
                }}
              />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="请先在工作流列表中选择一个工作流"
                style={{ padding: '60px 0' }}
              />
            ),
          },
        ]}
      />

      <WorkflowTemplateModal
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        projectName={activeProject || ''}
        viewName={selectedView !== 'all' ? selectedView : ''}
      />

      {/* Trigger Modal */}
      <WorkflowTriggerModal
        visible={triggerModalVisible}
        workflowName={triggerWorkflowName}
        projectName={currentProject || 'default'}
        onClose={() => setTriggerModalVisible(false)}
      />

      {/* Create Workflow Modal（全局工作区兜底） */}
      <Modal
        title="新建 Workflow V4 工作流"
        open={createModalVisible}
        onOk={handleCreateWorkflow}
        onCancel={() => setCreateModalVisible(false)}
        okText="创建并编排"
        cancelText="取消"
      >
        <div style={{ marginTop: 16 }}>
          <Text style={{ display: 'block', marginBottom: 6 }}>工作流标识名称:</Text>
          <Input
            placeholder="例如: service-deploy-pipeline"
            value={newWorkflowName}
            onChange={(e) => setNewWorkflowName(e.target.value)}
            style={{ marginBottom: 16 }}
            autoFocus
          />

          <Text style={{ display: 'block', marginBottom: 6 }}>描述说明:</Text>
          <Input.TextArea
            placeholder="工作流用途、触发频率或所属流水线说明"
            value={newWorkflowDesc}
            onChange={(e) => setNewWorkflowDesc(e.target.value)}
            rows={3}
          />
        </div>
      </Modal>

      {/* Workflow View Management Modal */}
      <Modal
        title={viewModalMode === 'create' ? '新建工作流视图' : `编辑工作流视图 [${viewFormName}]`}
        open={viewModalVisible}
        onCancel={() => setViewModalVisible(false)}
        onOk={handleSaveView}
        confirmLoading={viewSubmitting}
        width={680}
        okText="保存视图"
        cancelText="取消"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}>
          <div>
            <div style={{ marginBottom: 6, fontWeight: 500 }}>
              <span style={{ color: '#ff4d4f' }}>* </span>视图名称:
            </div>
            <Input
              placeholder="请输入视图名称 (如：生产流水线、前端工程)"
              value={viewFormName}
              onChange={(e) => setViewFormName(e.target.value)}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontWeight: 500 }}>包含的工作流:</span>
              <Space size="small">
                <Button
                  size="small"
                  type="link"
                  onClick={() =>
                    setViewSelectedWorkflowNames(viewAvailableWorkflows.map((w) => w.workflow_name))
                  }
                >
                  全选
                </Button>
                <Button
                  size="small"
                  type="link"
                  onClick={() => setViewSelectedWorkflowNames([])}
                >
                  清空
                </Button>
              </Space>
            </div>

            <div
              style={{
                maxHeight: 320,
                overflowY: 'auto',
                border: '1px solid #d9d9d9',
                borderRadius: 6,
                padding: '12px 16px',
              }}
            >
              {viewAvailableWorkflows.length > 0 ? (
                <Checkbox.Group
                  style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}
                  value={viewSelectedWorkflowNames}
                  onChange={(checkedValues) =>
                    setViewSelectedWorkflowNames(checkedValues as string[])
                  }
                >
                  {viewAvailableWorkflows.map((item) => (
                    <Checkbox key={item.workflow_name} value={item.workflow_name}>
                      <Space>
                        <Text strong>{item.workflow_display_name || item.workflow_name}</Text>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          ({item.workflow_name})
                        </Text>
                        <Tag color={item.workflow_type === 'common_workflow' ? 'geekblue' : 'purple'}>
                          {item.workflow_type === 'common_workflow' ? '自定义工作流' : '经典工作流'}
                        </Tag>
                      </Space>
                    </Checkbox>
                  ))}
                </Checkbox.Group>
              ) : (
                <Empty description="当前项目暂无可加入视图的工作流" style={{ padding: '24px 0' }} />
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Trigger Configuration Drawer */}
      <WorkflowTriggerConfigDrawer
        open={triggerConfigDrawerOpen}
        onClose={() => setTriggerConfigDrawerOpen(false)}
        workflowName={triggerConfigWorkflowName}
        projectName={activeProject || ''}
      />

      {/* Copy Workflow Modal */}
      <Modal
        title={`复制工作流 [${copyingWorkflow?.display_name || copyingWorkflow?.name}]`}
        open={copyModalVisible}
        onOk={() => copyForm.submit()}
        onCancel={() => {
          setCopyModalVisible(false);
          copyForm.resetFields();
        }}
        confirmLoading={copySubmitting}
        okText="确认复制"
        cancelText="取消"
      >
        <Form
          form={copyForm}
          layout="vertical"
          onFinish={handleConfirmCopy}
          style={{ marginTop: 16 }}
        >
          <Form.Item
            name="name"
            label="新工作流标识"
            rules={[
              { required: true, message: '请输入新工作流标识' },
              { pattern: /^[a-z0-9-]+$/, message: '仅支持小写字母、数字和中划线' },
            ]}
          >
            <Input placeholder="例如: service-deploy-copy" />
          </Form.Item>
          <Form.Item
            name="display_name"
            label="新工作流显示名"
            rules={[{ required: true, message: '请输入新工作流显示名' }]}
          >
            <Input placeholder="例如: 生产部署流水线-副本" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Auto Generate Workflow Modal */}
      <Modal
        title="按环境自动生成工作流"
        open={autoGenModalVisible}
        onOk={handleConfirmAutoGen}
        onCancel={() => setAutoGenModalVisible(false)}
        confirmLoading={autoGenLoading}
        okText="自动生成"
        cancelText="取消"
      >
        <div style={{ marginTop: 16 }}>
          <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
            根据指定环境中的服务组件与镜像构建定义，自动创建一套包含构建、部署、测试的标准化交付工作流。
          </Text>
          <div style={{ marginBottom: 6, fontWeight: 500 }}>
            <span style={{ color: '#ff4d4f' }}>* </span>选择目标环境:
          </div>
          <Select
            style={{ width: '100%' }}
            placeholder="请选择环境"
            value={autoGenEnvName}
            onChange={(val) => setAutoGenEnvName(val)}
            options={availableEnvs.map((e) => ({
              label: `${e.alias || e.name} (${e.name})`,
              value: e.name,
            }))}
          />
        </div>
      </Modal>
    </div>
  );
};

export default PipelinesPage;
