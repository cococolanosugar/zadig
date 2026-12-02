import React, { useState, useEffect, useCallback } from 'react';
import {
  Card,
  Table,
  Typography,
  Button,
  Space,
  Input,
  Tag,
  Empty,
  Modal,
  Form,
  DatePicker,
  Drawer,
  Descriptions,
  Popconfirm,
  Badge,
  Switch,
  Checkbox,
  Spin,
  Alert,
  Timeline,
  Calendar,
  Segmented,
  Select,
  Row,
  Col,
  Divider,
} from 'antd';
import {
  ScheduleOutlined,
  SearchOutlined,
  PlusOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  ReloadOutlined,
  CalendarOutlined,
  SettingOutlined,
  CopyOutlined,
  FileTextOutlined,
  SafetyOutlined,
  UnorderedListOutlined,
  ClockCircleOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { useSearchParams, useNavigate } from 'react-router-dom';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import {
  releasePlanApi,
  STANDARD_RELEASE_PLAN_PRESET_JOBS,
  type ReleasePlanItem,
  type ReleaseJobItem,
} from '../../api/releasePlan';
import templateApi, { templateCrudApi } from '../../api/template';
import { feedback } from '../../utils/feedback';
import { useAuthStore } from '../../stores/auth';

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;
const { RangePicker } = DatePicker;

const RELEASE_PLAN_VIEW_KEY = 'releasePlanViewMode';

const toUnixSeconds = (value?: number | string): number => {
  if (value === undefined || value === null || value === '') return 0;
  if (typeof value === 'number') {
    return value > 1e12 ? Math.floor(value / 1000) : value;
  }
  const asNum = Number(value);
  if (!Number.isNaN(asNum) && String(value).trim() !== '' && /^\d+$/.test(String(value).trim())) {
    return asNum > 1e12 ? Math.floor(asNum / 1000) : asNum;
  }
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.unix() : 0;
};

const planStatusColor = (status?: string): string => {
  const s = String(status || '').toLowerCase();
  if (s === 'success' || s === 'successed') return 'success';
  if (s === 'failed' || s === 'timeout' || s === 'cancelled') return 'error';
  if (s === 'executing' || s === 'in_progress' || s === 'running') return 'processing';
  if (s === 'wait_for_approval' || s === 'planning') return 'default';
  return 'blue';
};

// 已进入终态的 Job 不再提供执行/重试/跳过操作
const readOnlyJobStatus = (status?: string) =>
  ['success', 'skipped', 'cancelled'].includes(String(status || ''));

export const ReleasePlanPage: React.FC = () => {
  const { userInfo, token } = useAuthStore();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const targetId = searchParams.get('id') || searchParams.get('name');

  const [plans, setPlans] = useState<ReleasePlanItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [searchText, setSearchText] = useState<string>('');
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>(() => {
    const saved = localStorage.getItem(RELEASE_PLAN_VIEW_KEY);
    return saved === 'calendar' ? 'calendar' : 'list';
  });
  const [calendarMonth, setCalendarMonth] = useState<Dayjs>(() => dayjs());

  // Modal state
  const [createModalVisible, setCreateModalVisible] = useState<boolean>(false);
  const [creating, setCreating] = useState<boolean>(false);
  const [form] = Form.useForm();
  const [planTemplates, setPlanTemplates] = useState<Array<{ id: string; name: string }>>([]);
  const [loadingPlanTemplate, setLoadingPlanTemplate] = useState<boolean>(false);

  const loadPresetFourStages = () => {
    form.setFieldValue(
      'jobs',
      STANDARD_RELEASE_PLAN_PRESET_JOBS.map((item) => ({
        name: item.name,
        type: item.type,
        content: item.spec?.content || '',
      }))
    );
    feedback.message.success('已加载官方标准 4 阶段发布骨架');
  };

  useEffect(() => {
    if (!createModalVisible) return;
    templateApi
      .getReleasePlanTemplates()
      .then((list) => setPlanTemplates((list || []).map((t) => ({ id: t.id, name: t.name }))))
      .catch(() => setPlanTemplates([]));
  }, [createModalVisible]);

  const handleSelectPlanTemplate = async (templateId?: string) => {
    if (!templateId) return;
    setLoadingPlanTemplate(true);
    try {
      const detail = await templateCrudApi.getReleasePlanTemplateDetail(templateId);
      const jobs = Array.isArray(detail?.jobs) ? detail.jobs : [];
      form.setFieldValue(
        'jobs',
        jobs.map((j) => ({
          name: j.name,
          type: j.type || 'text',
          content: String((j.spec as { content?: string })?.content || ''),
        }))
      );
      feedback.message.success('已从发布计划模板填充任务阶段');
    } catch {
      feedback.message.error('加载发布计划模板详情失败');
    } finally {
      setLoadingPlanTemplate(false);
    }
  };

  // Hook Settings Modal state
  const [hookModalVisible, setHookModalVisible] = useState<boolean>(false);
  const [hookLoading, setHookLoading] = useState<boolean>(false);
  const [savingHook, setSavingHook] = useState<boolean>(false);
  const [hookForm] = Form.useForm();

  // Drawer state
  const [detailDrawerVisible, setDetailDrawerVisible] = useState<boolean>(false);
  const [activePlan, setActivePlan] = useState<ReleasePlanItem | null>(null);

  // R4-A2: 真实编排数据（getPlan 拉取的实时 jobs 与审批态）
  const [planDetail, setPlanDetail] = useState<ReleasePlanItem | null>(null);
  const [planDetailLoading, setPlanDetailLoading] = useState<boolean>(false);
  const [jobActing, setJobActing] = useState<string | null>(null);
  // 复制计划
  const [copyModalOpen, setCopyModalOpen] = useState<boolean>(false);
  const [copyTarget, setCopyTarget] = useState<ReleasePlanItem | null>(null);
  const [copyName, setCopyName] = useState<string>('');
  const [copying, setCopying] = useState<boolean>(false);
  // 操作日志
  const [logsModalOpen, setLogsModalOpen] = useState<boolean>(false);
  const [planLogs, setPlanLogs] = useState<any[]>([]);
  const [logsLoading, setLogsLoading] = useState<boolean>(false);
  // 定时执行与协同编辑会话状态
  const [scheduleModalOpen, setScheduleModalOpen] = useState<boolean>(false);
  const [scheduleDateTime, setScheduleDateTime] = useState<Dayjs | null>(null);
  const [savingSchedule, setSavingSchedule] = useState<boolean>(false);
  const [collabGroups, setCollabGroups] = useState<Array<{ section_name?: string; editors?: Array<{ user_name?: string; account?: string }> }>>([]);

  const fetchPlans = useCallback(async (mode: 'list' | 'calendar' = viewMode, month: Dayjs = calendarMonth) => {
    setLoading(true);
    try {
      let data: ReleasePlanItem[];
      if (mode === 'calendar') {
        const startTime = month.startOf('month').startOf('day').unix();
        const endTime = month.endOf('month').endOf('day').unix();
        data = await releasePlanApi.getPlans({
          pageNum: 1,
          pageSize: 9999,
          startTime,
          endTime,
        });
      } else {
        data = await releasePlanApi.getPlans();
      }
      setPlans(data);
    } catch (err: any) {
      setPlans([]);
      feedback.message.error(err?.message || '获取发布计划失败');
    } finally {
      setLoading(false);
    }
  }, [viewMode, calendarMonth]);

  useEffect(() => {
    fetchPlans(viewMode, calendarMonth);
  }, [fetchPlans, viewMode, calendarMonth]);

  const handleViewModeChange = (mode: 'list' | 'calendar') => {
    setViewMode(mode);
    localStorage.setItem(RELEASE_PLAN_VIEW_KEY, mode);
  };

  const openPlanDetail = (plan: ReleasePlanItem) => {
    setActivePlan(plan);
    setDetailDrawerVisible(true);
  };

  const plansOnDate = useCallback(
    (date: Dayjs) => {
      const dayStart = date.startOf('day').unix();
      const dayEnd = date.endOf('day').unix();
      return plans.filter((p) => {
        const start = toUnixSeconds(p.start_time);
        const end = toUnixSeconds(p.end_time) || start;
        if (!start && !end) return false;
        return start <= dayEnd && end >= dayStart;
      });
    },
    [plans]
  );

  const calendarCellRender = (current: Dayjs, info: { type: string; originNode: React.ReactElement }) => {
    if (info.type !== 'date') return info.originNode;
    const dayPlans = plansOnDate(current);
    return (
      <div style={{ minHeight: 72 }}>
        {info.originNode}
        <ul style={{ listStyle: 'none', margin: 0, padding: '2px 0 0', overflow: 'hidden' }}>
          {dayPlans.slice(0, 3).map((p) => (
            <li key={p.id || p._id || p.name} style={{ marginBottom: 2 }}>
              <Tag
                color={planStatusColor(p.status)}
                style={{
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  cursor: 'pointer',
                  marginInlineEnd: 0,
                  fontSize: 11,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  openPlanDetail(p);
                }}
              >
                {p.name}
              </Tag>
            </li>
          ))}
          {dayPlans.length > 3 ? (
            <li>
              <Text type="secondary" style={{ fontSize: 11 }}>
                +{dayPlans.length - 3} 更多
              </Text>
            </li>
          ) : null}
        </ul>
      </div>
    );
  };

  useEffect(() => {
    if (targetId && plans.length > 0) {
      const found = plans.find((p) => p.id === targetId || p.name === targetId);
      if (found) {
        setActivePlan(found);
        setDetailDrawerVisible(true);
      }
    }
  }, [targetId, plans]);

  const handleCreatePlan = async () => {
    try {
      const values = await form.validateFields();
      setCreating(true);

      const range = values.timeRange;
      const startTimeUnix = range && range[0] ? range[0].unix() : undefined;
      const endTimeUnix = range && range[1] ? range[1].unix() : undefined;
      const rawJobs = Array.isArray(values.jobs) ? values.jobs : [];
      const jobs: ReleaseJobItem[] = rawJobs
        .filter((j: { name?: string }) => Boolean(j?.name?.trim()))
        .map((j: { name: string; type?: string; content?: string }, idx: number) => ({
          id: `job-${Date.now()}-${idx}`,
          name: j.name.trim(),
          type: j.type || 'text',
          manager: values.manager || userInfo?.account || 'admin',
          spec: j.type === 'workflow' ? {} : { content: j.content || '', remark: '' },
        }));

      const payload: Partial<ReleasePlanItem> = {
        name: values.name,
        description: values.description,
        manager: values.manager || userInfo?.account || 'admin',
        start_time: startTimeUnix,
        end_time: endTimeUnix,
        status: 'planning',
        jobs,
      };

      await releasePlanApi.createPlan(payload);
      feedback.message.success(`发布计划 [${values.name}] 创建成功！`);
      setCreateModalVisible(false);
      form.resetFields();
      fetchPlans();
    } catch (err: any) {
      feedback.message.error(err?.message || '创建发布计划失败，请检查参数');
    } finally {
      setCreating(false);
    }
  };

  const handleDeletePlan = async (id: string, name: string) => {
    try {
      await releasePlanApi.deletePlan(id);
      feedback.message.success(`发布计划 [${name}] 已成功删除`);
      fetchPlans();
    } catch (err: any) {
      feedback.message.error(err?.message || '删除发布计划失败');
    }
  };

  // --- R4-A2: 真实 Job 执行编排 ---
  const loadPlanDetail = useCallback(async (planId: string) => {
    if (!planId) return;
    setPlanDetailLoading(true);
    try {
      const detail = await releasePlanApi.getPlan(planId);
      setPlanDetail(detail || null);
    } catch (err: unknown) {
      setPlanDetail(null);
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
        || (err instanceof Error ? err.message : '发布计划详情获取失败');
      feedback.message.error(msg);
    } finally {
      setPlanDetailLoading(false);
    }
  }, []);

  // Drawer 打开或活跃计划变化时拉取实时数据并建立协同 WS 订阅
  useEffect(() => {
    const planId = activePlan?.id || activePlan?._id || '';
    if (!detailDrawerVisible || !planId) {
      setPlanDetail(null);
      setCollabGroups([]);
      return;
    }
    loadPlanDetail(planId);
    releasePlanApi
      .getCollaborationEditors(planId)
      .then((snap) => {
        if (Array.isArray(snap?.groups)) {
          setCollabGroups(snap.groups);
        }
      })
      .catch(() => {});

    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(releasePlanApi.getCollaborationWsUrl(planId, token || undefined));
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data || '{}'));
          if (msg?.type === 'snapshot' && Array.isArray(msg?.snapshot?.groups)) {
            setCollabGroups(msg.snapshot.groups);
          }
        } catch {
          // 忽略非 JSON 心跳或控制帧
        }
      };
      ws.onerror = () => {
        // 社区后端未启用协同 WS 时静默降级
      };
    } catch {
      ws = null;
    }

    return () => {
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [detailDrawerVisible, activePlan, loadPlanDetail, token]);

  const handleSaveScheduleExecute = async (executeUnix: number) => {
    const targetPlan = planDetail || activePlan;
    const planId = targetPlan?.id || targetPlan?._id || '';
    if (!planId) return;
    setSavingSchedule(true);
    try {
      const startTs = toUnixSeconds(targetPlan?.start_time);
      const endTs = toUnixSeconds(targetPlan?.end_time);
      await releasePlanApi.scheduleExecuteReleasePlan(planId, executeUnix, startTs, endTs);
      feedback.message.success(executeUnix > 0 ? '定时执行时间已设置' : '已取消定时执行');
      setScheduleModalOpen(false);
      await loadPlanDetail(planId);
      fetchPlans();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
        || (err instanceof Error ? err.message : '设置定时执行时间失败');
      feedback.message.error(msg);
    } finally {
      setSavingSchedule(false);
    }
  };

  const runJobAction = async (
    job: ReleaseJobItem,
    action: 'execute' | 'retry' | 'skip'
  ) => {
    const planId = activePlan?.id || activePlan?._id || planDetail?.id || '';
    if (!planId || !job.id) return;
    setJobActing(`${action}-${job.id}`);
    try {
      if (action === 'execute') {
        await releasePlanApi.executeJob(planId, { id: job.id, name: job.name, type: job.type });
        feedback.message.success(`任务 [${job.name}] 已开始执行`);
      } else if (action === 'retry') {
        await releasePlanApi.retryJob(planId, { id: job.id });
        feedback.message.success(`任务 [${job.name}] 已重新入队重试`);
      } else {
        await releasePlanApi.skipJob(planId, { id: job.id });
        feedback.message.success(`任务 [${job.name}] 已跳过`);
      }
      await loadPlanDetail(planId);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
        || (err instanceof Error ? err.message : '任务操作失败');
      feedback.message.error(msg);
    } finally {
      setJobActing(null);
    }
  };

  const handleApprovePlan = async () => {
    const planId = activePlan?.id || activePlan?._id || planDetail?.id || '';
    if (!planId) return;
    setJobActing('approve');
    try {
      await releasePlanApi.approvePlan(planId);
      feedback.message.success('发布计划审批已通过');
      await loadPlanDetail(planId);
      fetchPlans();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
        || (err instanceof Error ? err.message : '审批操作失败');
      feedback.message.error(msg);
    } finally {
      setJobActing(null);
    }
  };

  const handleCopyPlan = async () => {
    const planId = copyTarget?.id || copyTarget?._id || '';
    if (!planId || !copyName.trim()) {
      feedback.message.warning('请输入新计划名称');
      return;
    }
    setCopying(true);
    try {
      await releasePlanApi.copyPlan(planId, copyName.trim());
      feedback.message.success(`发布计划已复制为 [${copyName.trim()}]`);
      setCopyModalOpen(false);
      setCopyName('');
      setCopyTarget(null);
      fetchPlans();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
        || (err instanceof Error ? err.message : '复制发布计划失败');
      feedback.message.error(msg);
    } finally {
      setCopying(false);
    }
  };

  const openPlanLogs = async (record: ReleasePlanItem) => {
    const planId = record.id || record._id || '';
    if (!planId) return;
    setLogsModalOpen(true);
    setLogsLoading(true);
    setPlanLogs([]);
    try {
      const logs = await releasePlanApi.getPlanLogs(planId);
      setPlanLogs(logs);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
        || (err instanceof Error ? err.message : '发布计划操作日志获取失败');
      feedback.message.error(msg);
    } finally {
      setLogsLoading(false);
    }
  };

  const handleOpenHookModal = async () => {
    setHookModalVisible(true);
    setHookLoading(true);
    try {
      const data = await releasePlanApi.getHookSettings();
      hookForm.setFieldsValue({
        enable: data.enable ?? false,
        enable_call_back: data.enable_call_back ?? false,
        hook_address: data.hook_address || '',
        hook_secret: data.hook_secret || '',
        hook_events: data.hook_events || [],
      });
    } catch (err: any) {
      feedback.message.error(err?.response?.data?.message || err?.message || '获取 Hook 设置失败');
    } finally {
      setHookLoading(false);
    }
  };

  const handleSaveHook = async () => {
    try {
      const values = await hookForm.validateFields();
      setSavingHook(true);
      await releasePlanApi.updateHookSettings({
        enable: Boolean(values.enable),
        enable_call_back: Boolean(values.enable_call_back),
        hook_address: values.hook_address || '',
        hook_secret: values.hook_secret || '',
        hook_events: values.hook_events || [],
      });
      feedback.message.success('发布计划 Hook 设置保存成功');
      setHookModalVisible(false);
    } catch (err: any) {
      if (err?.errorFields) return;
      feedback.message.error(err?.response?.data?.message || err?.message || '保存 Hook 设置失败');
    } finally {
      setSavingHook(false);
    }
  };

  const filteredPlans = plans.filter(
    (p) =>
      p.name.toLowerCase().includes(searchText.toLowerCase()) ||
      (p.manager && p.manager.toLowerCase().includes(searchText.toLowerCase())) ||
      (p.description && p.description.toLowerCase().includes(searchText.toLowerCase()))
  );

  const columns: ColumnsType<ReleasePlanItem> = [
    {
      title: '计划名称',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => (
        <Space orientation="vertical" size={2}>
          <Space orientation="horizontal">
            <ScheduleOutlined style={{ color: '#0066ff' }} />
            <Text strong>{name}</Text>
          </Space>
          {record.description && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              {record.description}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: '发布状态',
      dataIndex: 'status',
      key: 'status',
      width: 140,
      render: (status) => {
        // LOOP6-B1: 全量发布计划状态机映射（对齐 consts.go 16 种合法状态）
        const s = String(status || '');
        if (s === 'success') {
          return <Badge status="success" text={<Text style={{ color: '#52c41a' }}>已完成</Text>} />;
        }
        if (s === 'executing') {
          return <Badge status="processing" text={<Text style={{ color: '#0066ff' }}>发布中</Text>} />;
        }
        if (s === 'failed') {
          return <Badge status="error" text={<Text style={{ color: '#ff4d4f' }}>执行失败</Text>} />;
        }
        if (s === 'denied') {
          return <Badge status="error" text={<Text style={{ color: '#cf1322' }}>审批驳回</Text>} />;
        }
        if (s === 'timeout') {
          return <Badge status="warning" text={<Text style={{ color: '#fa8c16' }}>窗口超时</Text>} />;
        }
        if (s === 'cancel') {
          return <Badge status="default" text={<Text type="secondary">已终止</Text>} />;
        }
        if (s === 'finish_planning') {
          return <Badge status="processing" text={<Text style={{ color: '#13c2c2' }}>待执行</Text>} />;
        }
        if (s === 'wait_for_approval') {
          return <Badge status="warning" text={<Text style={{ color: '#faad14' }}>待审批</Text>} />;
        }
        if (s.startsWith('wait_for_')) {
          return <Badge status="warning" text={<Text style={{ color: '#faad14' }}>外部确认中</Text>} />;
        }
        return <Badge status="default" text={<Text type="secondary">规划中</Text>} />;
      },
    },
    {
      title: '发布窗口 / 目标上线时间',
      key: 'time_window',
      render: (_, record) => {
        const timeStr =
          record.release_time ||
          (record.start_time && record.end_time ? `${record.start_time} ~ ${record.end_time}` : '-');
        return (
          <Space size={6}>
            <CalendarOutlined style={{ color: '#8c8c8c' }} />
            <Text style={{ fontSize: 13 }}>{timeStr}</Text>
          </Space>
        );
      },
    },
    {
      title: '负责人',
      dataIndex: 'manager',
      key: 'manager',
      width: 160,
      render: (m) => <Tag color="geekblue">{m || '未指定'}</Tag>,
    },
    {
      title: '操作',
      key: 'action',
      width: 280,
      render: (_, record) => (
        <Space size="middle" wrap>
          <Button
            type="link"
            size="small"
            onClick={() => {
              setActivePlan(record);
              setDetailDrawerVisible(true);
            }}
          >
            详情编排
          </Button>
          <Button
            type="link"
            size="small"
            icon={<CopyOutlined />}
            onClick={() => {
              setCopyTarget(record);
              setCopyName(`${record.name}-copy`);
              setCopyModalOpen(true);
            }}
          >
            复制
          </Button>
          <Button type="link" size="small" icon={<FileTextOutlined />} onClick={() => openPlanLogs(record)}>
            查看日志
          </Button>
          <Popconfirm
            title={`确认删除发布计划 [${record.name}]？`}
            onConfirm={() => handleDeletePlan(record.id || record._id || '', record.name)}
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
    <div style={{ padding: '20px 24px', backgroundColor: '#f5f7fa', minHeight: 'calc(100vh - 110px)' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <Title level={4} style={{ margin: 0, fontWeight: 600, color: '#1f2d3d' }}>
            发布计划 (Release Plans)
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            跨项目、多业务线统一编排版本发布日历，跟踪版本发布窗口与里程碑进度
          </Text>
        </div>

        <Space orientation="horizontal" size={12} wrap>
          <Segmented
            value={viewMode}
            onChange={(v) => handleViewModeChange(v as 'list' | 'calendar')}
            options={[
              { label: '列表', value: 'list', icon: <UnorderedListOutlined /> },
              { label: '日历', value: 'calendar', icon: <CalendarOutlined /> },
            ]}
          />
          <Input
            placeholder="搜索发布计划名称 / 负责人"
            prefix={<SearchOutlined style={{ color: '#8c8c8c' }} />}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            allowClear
            style={{ width: 240, borderRadius: 4 }}
          />
          <Button icon={<ReloadOutlined />} onClick={() => fetchPlans()} loading={loading}>
            刷新
          </Button>
          <Button icon={<SettingOutlined />} onClick={handleOpenHookModal}>
            Hook 设置
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ borderRadius: 4 }}
            onClick={() => {
              form.resetFields();
              setCreateModalVisible(true);
            }}
          >
            新建发布计划
          </Button>
        </Space>
      </div>

      {/* Main: 列表 / 日历双视图 */}
      <Card
        variant="borderless"
        style={{ borderRadius: 8, border: '1px solid #ebeef5' }}
        styles={{ body: { padding: '16px 24px' } }}
      >
        {viewMode === 'calendar' ? (
          <Spin spinning={loading}>
            <Calendar
              value={calendarMonth}
              onPanelChange={(date) => setCalendarMonth(date)}
              onChange={(date) => setCalendarMonth(date)}
              cellRender={calendarCellRender}
            />
          </Spin>
        ) : (
        <Table
          rowKey={(r) => r.id || r._id || r.name}
          dataSource={filteredPlans}
          columns={columns}
          loading={loading}
          pagination={{ pageSize: 10, showTotal: (t) => `共 ${t} 个发布计划` }}
          locale={{
            emptyText: (
              <Empty
                description="暂无发布计划记录，可点击上方新建创建首个发布窗口"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              >
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => {
                    form.resetFields();
                    setCreateModalVisible(true);
                  }}
                >
                  新建发布计划
                </Button>
              </Empty>
            ),
          }}
        />
        )}
      </Card>

      {/* Create Modal */}
      <Modal
        title="新建版本发布计划"
        open={createModalVisible}
        onOk={handleCreatePlan}
        onCancel={() => setCreateModalVisible(false)}
        confirmLoading={creating}
        okText="立即创建"
        cancelText="取消"
        width={680}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          style={{ marginTop: 16 }}
          initialValues={{
            manager: userInfo?.account || 'admin',
            jobs: STANDARD_RELEASE_PLAN_PRESET_JOBS.map((item) => ({
              name: item.name,
              type: item.type,
              content: item.spec?.content || '',
            })),
          }}
        >
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="name"
                label="计划标识名称"
                rules={[{ required: true, message: '请输入发布计划名称' }]}
              >
                <Input placeholder="例如: 2026Q3-核心微服务大版本上线" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="manager" label="主负责人">
                <Input placeholder="输入负责人姓名或邮箱" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={14}>
              <Form.Item name="timeRange" label="计划发布时间窗口">
                <RangePicker showTime style={{ width: '100%' }} format="YYYY-MM-DD HH:mm" />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item name="template_id" label="从发布模板加载 (可选)">
                <Select
                  allowClear
                  loading={loadingPlanTemplate}
                  placeholder="选择发布计划模板"
                  options={planTemplates.map((t) => ({ label: t.name, value: t.id }))}
                  onChange={handleSelectPlanTemplate}
                />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="description" label="计划目标与变更说明">
            <TextArea rows={2} placeholder="简述本次版本发布的核心业务功能、上下游依赖与风险预案" />
          </Form.Item>

          <Divider titlePlacement="left" style={{ margin: '8px 0 12px' }}>
            <Space size={12}>
              <Text strong style={{ fontSize: 13 }}>发布内容与阶段分类</Text>
              <Button type="link" size="small" style={{ padding: 0 }} onClick={loadPresetFourStages}>
                重置为官方标准 4 阶段（中间件变更 / 服务变更 / 发布验证 / 回滚策略）
              </Button>
            </Space>
          </Divider>

          <Form.List name="jobs">
            {(fields, { add, remove }) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {fields.map(({ key, name, ...restField }) => (
                  <Row gutter={8} key={key} align="middle">
                    <Col span={7}>
                      <Form.Item
                        {...restField}
                        name={[name, 'name']}
                        rules={[{ required: true, message: '阶段名称' }]}
                        style={{ marginBottom: 0 }}
                      >
                        <Input placeholder="阶段名称" />
                      </Form.Item>
                    </Col>
                    <Col span={6}>
                      <Form.Item
                        {...restField}
                        name={[name, 'type']}
                        initialValue="text"
                        style={{ marginBottom: 0 }}
                      >
                        <Select
                          options={[
                            { label: '文本检查项 (text)', value: 'text' },
                            { label: '工作流变更 (workflow)', value: 'workflow' },
                          ]}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={9}>
                      <Form.Item {...restField} name={[name, 'content']} style={{ marginBottom: 0 }}>
                        <Input placeholder="说明或变更摘要（可选）" />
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
                  onClick={() => add({ name: '', type: 'text', content: '' })}
                >
                  添加发布阶段
                </Button>
              </div>
            )}
          </Form.List>
        </Form>
      </Modal>

      {/* Detail Drawer */}
      <Drawer
        title={
          <Space>
            <ScheduleOutlined style={{ color: '#0066ff' }} />
            <span>发布计划详情编排: {activePlan?.name}</span>
          </Space>
        }
        open={detailDrawerVisible}
        onClose={() => {
          setDetailDrawerVisible(false);
          setActivePlan(null);
          if (targetId) {
            navigate('/v1/releasePlan');
          }
        }}
        size="large"
      >
        {activePlan && (
          <div>
            <Descriptions bordered column={1} size="small" style={{ marginBottom: 24 }}>
              <Descriptions.Item label="计划名称">{planDetail?.name || activePlan.name}</Descriptions.Item>
              <Descriptions.Item label="当前状态">
                {(() => {
                  // LOOP6-B1: 详情顶部状态 Tag 全量映射，避免驳回/终止误显为 planning
                  const s = String(planDetail?.status || activePlan.status || 'planning');
                  const map: Record<string, { color: string; label: string }> = {
                    success: { color: 'success', label: '已完成' },
                    executing: { color: 'processing', label: '发布中' },
                    failed: { color: 'error', label: '执行失败' },
                    denied: { color: 'error', label: '审批驳回' },
                    timeout: { color: 'warning', label: '窗口超时' },
                    cancel: { color: 'default', label: '已终止' },
                    finish_planning: { color: 'cyan', label: '待执行' },
                    wait_for_approval: { color: 'warning', label: '待审批' },
                    planning: { color: 'default', label: '规划中' },
                  };
                  const hit = map[s] || (s.startsWith('wait_for_')
                    ? { color: 'warning', label: '外部确认中' }
                    : { color: 'default', label: '规划中' });
                  return <Tag color={hit.color}>{hit.label}</Tag>;
                })()}
              </Descriptions.Item>
              <Descriptions.Item label="责任人">{planDetail?.manager || activePlan.manager || '-'}</Descriptions.Item>
              <Descriptions.Item label="发布窗口">{planDetail?.release_time || activePlan.release_time || '-'}</Descriptions.Item>
              <Descriptions.Item label="定时执行">
                {(() => {
                  const currentPlan = planDetail || activePlan;
                  const schedTs = Number(currentPlan?.schedule_execute_time || 0);
                  const isPlanning = String(currentPlan?.status || 'planning') === 'planning';
                  return (
                    <Space orientation="horizontal" size={8} wrap>
                      {schedTs > 0 ? (
                        <Tag icon={<ClockCircleOutlined />} color="processing">
                          {dayjs(schedTs * 1000).format('YYYY-MM-DD HH:mm:ss')}
                        </Tag>
                      ) : (
                        <Text type="secondary">未设置</Text>
                      )}
                      {isPlanning && (
                        <>
                          <Button
                            size="small"
                            type="link"
                            style={{ padding: 0 }}
                            icon={<ClockCircleOutlined />}
                            onClick={() => {
                              setScheduleDateTime(schedTs > 0 ? dayjs(schedTs * 1000) : dayjs().add(1, 'hour'));
                              setScheduleModalOpen(true);
                            }}
                          >
                            {schedTs > 0 ? '修改定时' : '设置定时执行'}
                          </Button>
                          {schedTs > 0 && (
                            <Popconfirm
                              title="确定取消定时执行设置？"
                              onConfirm={() => void handleSaveScheduleExecute(0)}
                              okText="确认取消"
                              cancelText="保留"
                            >
                              <Button size="small" type="link" danger style={{ padding: 0 }} loading={savingSchedule}>
                                取消定时
                              </Button>
                            </Popconfirm>
                          )}
                        </>
                      )}
                    </Space>
                  );
                })()}
              </Descriptions.Item>
              <Descriptions.Item label="说明备注">{planDetail?.description || activePlan.description || '无详细说明'}</Descriptions.Item>
            </Descriptions>

            {collabGroups.length > 0 && (
              <Alert
                type="info"
                showIcon
                icon={<TeamOutlined />}
                style={{ marginBottom: 16 }}
                title="当前实时协同编辑成员"
                description={
                  <Space size={6} wrap>
                    {collabGroups.flatMap((g, gi) =>
                      (g.editors || []).map((ed, ei) => (
                        <Tag key={`${gi}-${ei}`} color="blue">
                          {ed.user_name || ed.account || '协作者'}
                          {g.section_name ? ` · ${g.section_name}` : ''}
                        </Tag>
                      ))
                    )}
                  </Space>
                }
              />
            )}

            {/* R4-A2: 审批门禁（wait_for_approval 或包含审批节点时渲染） */}
            {(planDetail?.status === 'wait_for_approval' ||
              (planDetail?.jobs || []).some((j) => j.type === 'approval')) && (
              <Alert
                type="warning"
                showIcon
                icon={<SafetyOutlined />}
                title="该发布计划等待审批"
                description="审批通过后发布计划才能继续推进执行。"
                style={{ marginBottom: 16, borderRadius: 6 }}
                action={
                  <Button
                    type="primary"
                    size="small"
                    icon={<CheckCircleOutlined />}
                    loading={jobActing === 'approve'}
                    onClick={handleApprovePlan}
                  >
                    审批通过
                  </Button>
                }
              />
            )}

            <Title level={5} style={{ marginTop: 8 }}>
              发布任务编排 (Jobs)
            </Title>
            <Paragraph type="secondary" style={{ fontSize: 13 }}>
              计划内的真实发布任务列表，执行状态与操作实时同步服务端。
            </Paragraph>

            <Table
              rowKey={(j) => j.id || j.name}
              dataSource={planDetail?.jobs || []}
              loading={planDetailLoading}
              pagination={false}
              size="small"
              columns={[
                {
                  title: 'Job 名称',
                  dataIndex: 'name',
                  key: 'name',
                  render: (n) => <Text strong>{String(n || '-')}</Text>,
                },
                {
                  title: '类型',
                  dataIndex: 'type',
                  key: 'type',
                  width: 120,
                  render: (t) => <Tag color="geekblue">{String(t || '-')}</Tag>,
                },
                {
                  title: '状态',
                  dataIndex: 'status',
                  key: 'status',
                  width: 110,
                  render: (s) => {
                    // LOOP6-B1: Job 状态增加 timeout / cancel
                    switch (s) {
                      case 'success':
                      case 'done':
                        return <Tag color="success">成功</Tag>;
                      case 'failed':
                        return <Tag color="error">失败</Tag>;
                      case 'executing':
                      case 'running':
                        return <Tag color="processing">执行中</Tag>;
                      case 'skipped':
                        return <Tag color="default">已跳过</Tag>;
                      case 'timeout':
                        return <Tag color="warning">超时</Tag>;
                      case 'cancel':
                      case 'cancelled':
                        return <Tag color="default">终止</Tag>;
                      case 'wait_for_approval':
                        return <Tag color="warning">待审批</Tag>;
                      default:
                        return <Tag color="default">待执行</Tag>;
                    }
                  },
                },
                {
                  title: '负责人 / 执行人',
                  key: 'people',
                  width: 170,
                  render: (_, j) => (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {j.manager || '-'}{j.executed_by ? ` / ${j.executed_by}` : ''}
                    </Text>
                  ),
                },
                {
                  title: '操作',
                  key: 'job_action',
                  width: 190,
                  render: (_, j: ReleaseJobItem) => {
                    const planId = activePlan?.id || activePlan?._id || '';
                    const actionable = Boolean(planId && j.id && !readOnlyJobStatus(j.status));
                    return (
                      <Space size={0}>
                        {j.status === 'failed' ? (
                          <Button
                            type="link"
                            size="small"
                            disabled={!actionable}
                            loading={jobActing === `retry-${j.id}`}
                            onClick={() => runJobAction(j, 'retry')}
                          >
                            重试
                          </Button>
                        ) : (
                          <Button
                            type="link"
                            size="small"
                            disabled={!actionable}
                            loading={jobActing === `execute-${j.id}`}
                            onClick={() => runJobAction(j, 'execute')}
                          >
                            执行
                          </Button>
                        )}
                        <Button
                          type="link"
                          size="small"
                          disabled={!actionable}
                          loading={jobActing === `skip-${j.id}`}
                          onClick={() => runJobAction(j, 'skip')}
                        >
                          跳过
                        </Button>
                      </Space>
                    );
                  },
                },
              ]}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={planDetailLoading ? '正在加载编排任务...' : '该计划暂无编排任务，可在创建时定义 Job 列表'}
                  />
                ),
              }}
            />
          </div>
        )}
      </Drawer>

      {/* 复制发布计划 Modal (R4-A2) */}
      <Modal
        title={`复制发布计划: ${copyTarget?.name || ''}`}
        open={copyModalOpen}
        onOk={handleCopyPlan}
        onCancel={() => {
          setCopyModalOpen(false);
          setCopyTarget(null);
        }}
        confirmLoading={copying}
        okText="确认复制"
        cancelText="取消"
        width={480}
      >
        <div style={{ paddingTop: 16 }}>
          <Text style={{ display: 'block', marginBottom: 8 }}>新计划名称:</Text>
          <Input
            placeholder="输入新发布计划名称"
            value={copyName}
            onChange={(e) => setCopyName(e.target.value)}
          />
        </div>
      </Modal>

      {/* 发布计划操作日志 Modal (R4-A2) */}
      <Modal
        title={`发布计划操作日志${activePlan ? `: ${activePlan.name}` : ''}`}
        open={logsModalOpen}
        onCancel={() => setLogsModalOpen(false)}
        footer={[
          <Button key="close" type="primary" onClick={() => setLogsModalOpen(false)}>
            关闭
          </Button>,
        ]}
        width={640}
      >
        <Spin spinning={logsLoading}>
          {planLogs.length > 0 ? (
            <Timeline
              style={{ marginTop: 16 }}
              items={planLogs.map((log, idx) => ({
                key: idx,
                children: (
                  <div>
                    <Text strong>{String(log?.username || log?.user_name || log?.user || '-')}</Text>
                    <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                      {log?.time ? new Date(typeof log.time === 'number' ? log.time * 1000 : log.time).toLocaleString() : ''}
                    </Text>
                    <div>
                      <Text style={{ fontSize: 13 }}>{String(log?.content || log?.message || JSON.stringify(log))}</Text>
                    </div>
                  </div>
                ),
              }))}
            />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无操作日志" style={{ padding: '24px 0' }} />
          )}
        </Spin>
      </Modal>

      {/* Hook Settings Modal */}
      <Modal
        title="发布计划 Hook 设置"
        open={hookModalVisible}
        onOk={handleSaveHook}
        onCancel={() => setHookModalVisible(false)}
        confirmLoading={savingHook}
        okText="保存配置"
        cancelText="取消"
        width={580}
      >
        <Spin spinning={hookLoading}>
          <Form
            form={hookForm}
            layout="vertical"
            style={{ marginTop: 16 }}
            initialValues={{
              enable: false,
              enable_call_back: false,
              hook_events: [],
            }}
          >
            <Form.Item
              name="enable"
              label="启用 Webhook 事件通知"
              valuePropName="checked"
              extra="开启后，发布计划状态变更时将向目标地址发送 HTTP POST Webhook 请求。"
            >
              <Switch />
            </Form.Item>
            <Form.Item
              name="hook_address"
              label="Webhook 地址"
              rules={[
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (getFieldValue('enable') && !value) {
                      return Promise.reject(new Error('启用通知时必须填写 Webhook 地址'));
                    }
                    return Promise.resolve();
                  },
                }),
              ]}
            >
              <Input placeholder="https://api.example.com/webhook/release" />
            </Form.Item>
            <Form.Item
              name="hook_secret"
              label="签名密钥 (Secret)"
              extra="用于生成 X-Zadig-Signature 请求签名防篡改校验，可选。"
            >
              <Input.Password placeholder="输入签名校验密钥" />
            </Form.Item>
            <Form.Item
              name="hook_events"
              label="触发事件类型"
              extra="勾选需要向 Webhook 发送通知的发布阶段事件。"
            >
              <Checkbox.Group
                options={[
                  { label: '完成规划 (finish_planning)', value: 'finish_planning' },
                  { label: '开始执行 (start_execute)', value: 'start_execute' },
                  { label: '所有任务完成 (all_job_done)', value: 'all_job_done' },
                ]}
              />
            </Form.Item>
            <Form.Item
              name="enable_call_back"
              label="开启回调状态接收 (Callback)"
              valuePropName="checked"
              extra="允许外部系统通过回调接口更新发布计划状态或注入审批结果。"
            >
              <Switch />
            </Form.Item>
          </Form>
        </Spin>
      </Modal>

      {/* Schedule Execute Time Modal */}
      <Modal
        title="设置发布计划定时执行时间"
        open={scheduleModalOpen}
        onOk={() => {
          if (!scheduleDateTime) {
            feedback.message.warning('请选择定时执行时间');
            return;
          }
          void handleSaveScheduleExecute(scheduleDateTime.unix());
        }}
        onCancel={() => setScheduleModalOpen(false)}
        confirmLoading={savingSchedule}
        okText="保存定时"
        cancelText="取消"
        destroyOnHidden
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 8 }}>
          <Alert
            type="info"
            showIcon
            title="仅规划中 (planning) 状态的发布计划支持设置或修改定时执行时间，到达设定时间后系统将自动触发执行。"
          />
          <DatePicker
            showTime
            style={{ width: '100%' }}
            value={scheduleDateTime}
            onChange={(val) => setScheduleDateTime(val)}
            placeholder="请选择发布计划预约执行日期与时间"
          />
        </div>
      </Modal>
    </div>
  );
};

export default ReleasePlanPage;
