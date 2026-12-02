import React, { useState, useEffect, useCallback } from 'react';
import {
  Typography,
  Button,
  Space,
  Tabs,
  Card,
  Table,
  Tag,
  Alert,
  Select,
  Modal,
  Drawer,
  Descriptions,
  Form,
  Input,
  Row,
  Col,
  Statistic,
  Dropdown,
  Popconfirm,
  Empty,
} from 'antd';
import {
  RocketOutlined,
  ScheduleOutlined,
  BranchesOutlined,
  TeamOutlined,
  CloudServerOutlined,
  AppstoreOutlined,
  HistoryOutlined,
  ReloadOutlined,
  PlusOutlined,
  SendOutlined,
  InfoCircleOutlined,
  DownOutlined,
  DownloadOutlined,
  CheckCircleOutlined,
  EditOutlined,
  DeleteOutlined,
  EyeOutlined,
  CodeOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import type { ColumnsType } from 'antd/es/table';
import { useProjectStore } from '../../stores/project';
import { useAuthStore } from '../../stores/auth';
import LogViewer from '../../components/Terminal/LogViewer';
import { PodTerminal } from '../../components/Terminal/PodTerminal';
import plutusApi, {
  type PlutusCustomer,
  type PlutusCustomerGroup,
  type PlutusVersion,
  type PlutusOperationLog,
} from '../../api/plutus';
import { feedback } from '../../utils/feedback';

const { Title, Text, Paragraph } = Typography;

export const PlutusDeliveryPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { projects, currentProject, setCurrentProject } = useProjectStore();
  const { token } = useAuthStore();

  const [activeTab, setActiveTab] = useState<string>('board');
  const [loading, setLoading] = useState<boolean>(false);
  const [enterpriseServiceAvailable, setEnterpriseServiceAvailable] = useState<boolean>(true);

  // 数据列表
  const [groups, setGroups] = useState<PlutusCustomerGroup[]>([]);
  const [customers, setCustomers] = useState<PlutusCustomer[]>([]);
  const [versions, setVersions] = useState<PlutusVersion[]>([]);
  const [logs, setLogs] = useState<PlutusOperationLog[]>([]);

  // 弹窗状态
  const [createCustomerVisible, setCreateCustomerVisible] = useState<boolean>(false);
  const [editingCustomer, setEditingCustomer] = useState<PlutusCustomer | null>(null);
  const [createGroupVisible, setCreateGroupVisible] = useState<boolean>(false);
  const [editingGroup, setEditingGroup] = useState<PlutusCustomerGroup | null>(null);
  const [groupPreviewOpen, setGroupPreviewOpen] = useState<boolean>(false);
  const [groupPreviewData, setGroupPreviewData] = useState<{ groupName: string; versions: unknown }>({
    groupName: '',
    versions: null,
  });
  const [pushModalVisible, setPushModalVisible] = useState<boolean>(false);
  const [selectedVersion, setSelectedVersion] = useState<PlutusVersion | null>(null);
  const [createVersionVisible, setCreateVersionVisible] = useState<boolean>(false);
  const [versionDetailOpen, setVersionDetailOpen] = useState<boolean>(false);
  const [versionDetailData, setVersionDetailData] = useState<PlutusVersion | null>(null);
  const [productModalOpen, setProductModalOpen] = useState<boolean>(false);
  const [productResourcesModal, setProductResourcesModal] = useState<{ open: boolean; data: unknown }>({
    open: false,
    data: null,
  });
  const [versionKeysModal, setVersionKeysModal] = useState<{ open: boolean; versionName: string; keys: string[] }>({
    open: false,
    versionName: '',
    keys: [],
  });
  const [productList, setProductList] = useState<Array<{ product_name: string }>>([]);

  // 客户控制台 Drawer
  const [consoleDrawerVisible, setConsoleDrawerVisible] = useState<boolean>(false);
  const [currentCustomer, setCurrentCustomer] = useState<PlutusCustomer | null>(null);
  const [customerWorkloads, setCustomerWorkloads] = useState<unknown[]>([]);
  const [customerPods, setCustomerPods] = useState<unknown[]>([]);
  const [customerHistory, setCustomerHistory] = useState<unknown[]>([]);
  const [customerRenderSet, setCustomerRenderSet] = useState<unknown>(null);
  const [customerConfigData, setCustomerConfigData] = useState<unknown>(null);
  const [customerHelmServices, setCustomerHelmServices] = useState<unknown[]>([]);
  const [customerEnvStatus, setCustomerEnvStatus] = useState<string>('');
  const [consoleLoading, setConsoleLoading] = useState<boolean>(false);
  const [renderSetDeployOpen, setRenderSetDeployOpen] = useState<boolean>(false);
  const [renderSetJson, setRenderSetJson] = useState<string>('{}');
  const [deployingRenderSet, setDeployingRenderSet] = useState<boolean>(false);
  const [podOpsModal, setPodOpsModal] = useState<{
    mode: 'logs' | 'exec' | null;
    podName: string;
    containers: string[];
    containerName: string;
  }>({ mode: null, podName: '', containers: [], containerName: '' });

  const [customerForm] = Form.useForm();
  const [groupForm] = Form.useForm();
  const [pushForm] = Form.useForm();
  const [versionForm] = Form.useForm();
  const [productForm] = Form.useForm();

  const currentProjectName = currentProject || projects[0]?.name || '';

  const loadData = useCallback(async () => {
    if (!currentProjectName) return;
    setLoading(true);
    try {
      const [grpList, custList, verList, opList, prodList] = await Promise.all([
        plutusApi.listCustomerGroups(currentProjectName).catch(() => []),
        plutusApi.listCustomers(currentProjectName).catch(() => []),
        plutusApi.listVersions(currentProjectName).catch(() => []),
        plutusApi.listOperations({ productName: currentProjectName }).catch(() => []),
        plutusApi.listProducts().catch(() => []),
      ]);

      setGroups(grpList);
      setCustomers(custList);
      setVersions(verList);
      setLogs(opList);
      setProductList(Array.isArray(prodList) ? prodList : []);

      // 若所有列表全部空且后端无 plutus 微服务响应
      if (grpList.length === 0 && custList.length === 0 && verList.length === 0) {
        setEnterpriseServiceAvailable(false);
      } else {
        setEnterpriseServiceAvailable(true);
      }
    } catch {
      setEnterpriseServiceAvailable(false);
    } finally {
      setLoading(false);
    }
  }, [currentProjectName]);

  const handleCreateProduct = async () => {
    try {
      const values = await productForm.validateFields();
      const name = String(values.product_name || '').trim();
      await plutusApi.createProduct({ product_name: name });
      feedback.message.success(`创建交付产品 [${name}] 成功`);
      setProductModalOpen(false);
      productForm.resetFields();
      setCurrentProject(name);
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '创建交付产品失败');
    }
  };

  const handleDeleteProduct = async () => {
    if (!currentProjectName) return;
    try {
      await plutusApi.deleteProduct(currentProjectName);
      feedback.message.success(`已删除交付产品 [${currentProjectName}]`);
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '删除交付产品失败');
    }
  };

  const handleViewProductResources = async () => {
    if (!currentProjectName) return;
    try {
      const res = await plutusApi.getProductResources(currentProjectName);
      setProductResourcesModal({ open: true, data: res });
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '获取产品资源失败');
    }
  };

  const handleInspectVersionKeys = async (v: PlutusVersion) => {
    try {
      const keys = await plutusApi.getVersionKeys(currentProjectName, v.version_name);
      setVersionKeysModal({ open: true, versionName: v.version_name, keys: Array.isArray(keys) ? keys : [] });
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '获取版本变量 Key 失败');
    }
  };

  const handleCheckCustomerVersion = async (customer: PlutusCustomer) => {
    try {
      const res = await plutusApi.checkVersion(currentProjectName, customer.customer_name);
      feedback.message.info(`版本检查完成: ${typeof res === 'string' ? res : JSON.stringify(res || '正常')}`);
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '客户版本检查失败');
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  // 新建/编辑客户提交
  const handleSaveCustomer = async () => {
    try {
      const values = await customerForm.validateFields();
      if (editingCustomer) {
        await plutusApi.updateCustomer({
          ...editingCustomer,
          ...values,
          product_name: currentProjectName,
        });
        feedback.message.success(`更新客户 [${editingCustomer.customer_name}] 信息成功`);
      } else {
        await plutusApi.createCustomer({
          ...values,
          product_name: currentProjectName,
        });
        feedback.message.success('创建交付客户成功');
      }
      setCreateCustomerVisible(false);
      setEditingCustomer(null);
      customerForm.resetFields();
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '保存客户信息失败');
    }
  };

  // 新建交付版本
  const handleCreateVersion = async () => {
    try {
      const values = await versionForm.validateFields();
      await plutusApi.createVersion({
        ...values,
        product_name: currentProjectName,
      });
      feedback.message.success(`交付版本 [${values.version_name}] 创建成功`);
      setCreateVersionVisible(false);
      versionForm.resetFields();
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '创建交付版本失败');
    }
  };

  const handleDeleteVersion = async (v: PlutusVersion) => {
    try {
      await plutusApi.deleteVersion({
        productName: currentProjectName,
        versionName: v.version_name,
        versionID: v.version_id || '',
      });
      feedback.message.success(`已删除交付版本 [${v.version_name}]`);
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '删除交付版本失败');
    }
  };

  const handleViewVersionDetail = async (v: PlutusVersion) => {
    try {
      const detail = await plutusApi
        .getSingleVersion(currentProjectName, v.version_name, v.version_id || '')
        .catch(() => v);
      setVersionDetailData(detail || v);
      setVersionDetailOpen(true);
    } catch {
      setVersionDetailData(v);
      setVersionDetailOpen(true);
    }
  };

  // 新建/编辑客户组提交
  const handleSaveGroup = async () => {
    try {
      const values = await groupForm.validateFields();
      if (editingGroup) {
        await plutusApi.updateCustomerGroup({
          ...editingGroup,
          ...values,
          product_name: currentProjectName,
        });
        feedback.message.success('更新客户分组成功');
      } else {
        await plutusApi.createCustomerGroup({
          ...values,
          product_name: currentProjectName,
        });
        feedback.message.success('创建客户分组成功');
      }
      setCreateGroupVisible(false);
      setEditingGroup(null);
      groupForm.resetFields();
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '保存客户分组失败');
    }
  };

  const handleDeleteGroup = async (group: PlutusCustomerGroup) => {
    if ((group.customers && group.customers.length > 0) || (group.customer_count && group.customer_count > 0)) {
      feedback.message.warning('客户组中还存在客户，请先移除或迁移客户后再删除分组');
      return;
    }
    const gid = group.group_id || group.group_name;
    try {
      await plutusApi.deleteCustomerGroup(gid);
      feedback.message.success(`客户分组 [${group.group_name}] 已删除`);
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '删除客户分组失败');
    }
  };

  const handlePreviewGroupVersions = async (group: PlutusCustomerGroup) => {
    const gid = group.group_id || group.group_name;
    try {
      const res = await plutusApi.previewGroupVersions(gid);
      setGroupPreviewData({ groupName: group.group_name, versions: res });
      setGroupPreviewOpen(true);
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '获取分组版本预览失败');
    }
  };

  const handleOpenDistributeForGroup = (group: PlutusCustomerGroup) => {
    pushForm.setFieldsValue({
      group_name: group.group_name,
      deploy_type: 'byRenderSet',
    });
    if (versions.length > 0 && !selectedVersion) {
      setSelectedVersion(versions[0]);
    }
    setPushModalVisible(true);
  };

  const handleOpenCustomerConsole = async (customer: PlutusCustomer) => {
    setCurrentCustomer(customer);
    setConsoleDrawerVisible(true);
    setConsoleLoading(true);
    setCustomerHistory([]);
    setCustomerRenderSet(null);
    setCustomerConfigData(null);
    setCustomerHelmServices([]);
    setCustomerEnvStatus('');
    try {
      const [wList, pList, histList, rsData, envCheck, cfgData, helmSvcs] = await Promise.all([
        plutusApi.listCustomerWorkloads(currentProjectName, customer.customer_name).catch(() => []),
        plutusApi.listCustomerPods(currentProjectName, customer.customer_name).catch(() => []),
        plutusApi.getDeployHistory(currentProjectName, customer.customer_name).catch(() => []),
        plutusApi.getCurrentRenderSet(currentProjectName, customer.customer_name).catch(() => null),
        plutusApi.checkCustomerEnv(currentProjectName, customer.customer_name).catch(() => null),
        plutusApi.getCustomerConfig(currentProjectName, customer.customer_name).catch(() => null),
        plutusApi.getCustomerHelmServices(currentProjectName, customer.customer_name).catch(() => []),
      ]);
      setCustomerWorkloads(wList);
      setCustomerPods(pList);
      setCustomerHistory(Array.isArray(histList) ? histList : []);
      setCustomerRenderSet(rsData);
      setCustomerEnvStatus(envCheck?.status || '');
      setCustomerConfigData(cfgData);
      setCustomerHelmServices(Array.isArray(helmSvcs) ? helmSvcs : []);
    } finally {
      setConsoleLoading(false);
    }
  };

  const handleRestartWorkload = async (workloadName: string, workloadType: string) => {
    if (!currentCustomer) return;
    try {
      await plutusApi.restartCustomerWorkload(
        workloadName,
        currentProjectName,
        currentCustomer.customer_name,
        workloadType || 'Deployment'
      );
      feedback.message.success(`已触发工作负载 [${workloadName}] 重启`);
      await handleOpenCustomerConsole(currentCustomer);
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '重启工作负载失败');
    }
  };

  const handleDeployByHistory = async (histItem: Record<string, unknown>) => {
    if (!currentCustomer) return;
    const versionName = String(histItem.version_name || histItem.version || '');
    const versionID = String(histItem.version_id || histItem.id || '');
    if (!versionName) {
      feedback.message.warning('历史记录缺少版本号信息，无法回溯部署');
      return;
    }
    try {
      await plutusApi.deployByHistory({
        productName: currentProjectName,
        customerName: currentCustomer.customer_name,
        versionName,
        versionID,
      });
      feedback.message.success(`已发起历史版本 [${versionName}] 回溯重新部署`);
      await handleOpenCustomerConsole(currentCustomer);
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '历史版本部署失败');
    }
  };

  const handleDownloadLicense = async (customer: PlutusCustomer) => {
    try {
      const blob = await plutusApi.downloadCustomerLicense(currentProjectName, customer.customer_name);
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${customer.customer_name}-license`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      feedback.message.success('客户 License 下载已触发');
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '下载客户 License 失败');
    }
  };

  const handleOpenRenderSetDeploy = async (customer: PlutusCustomer) => {
    setRenderSetDeployOpen(true);
    try {
      const params = await plutusApi
        .getDeployParameters(currentProjectName, customer.customer_name)
        .catch(() => null);
      setRenderSetJson(JSON.stringify(params || customerRenderSet || {}, null, 2));
    } catch {
      setRenderSetJson(JSON.stringify(customerRenderSet || {}, null, 2));
    }
  };

  const handleSubmitRenderSetDeploy = async () => {
    if (!currentCustomer) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(renderSetJson || '{}');
    } catch {
      feedback.message.error('RenderSet 参数必须为合法的 JSON 格式');
      return;
    }
    setDeployingRenderSet(true);
    try {
      await plutusApi.deployByRenderSet(currentProjectName, currentCustomer.customer_name, parsed);
      feedback.message.success(`已向客户 [${currentCustomer.customer_name}] 下发 RenderSet 差量部署`);
      setRenderSetDeployOpen(false);
      await handleOpenCustomerConsole(currentCustomer);
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : 'RenderSet 部署下发失败');
    } finally {
      setDeployingRenderSet(false);
    }
  };

  // 路由深链处理：/customer/detail/:customerName/console 或 /version/create
  useEffect(() => {
    const consoleMatch = location.pathname.match(/customer\/detail\/([^/]+)\/console/);
    if (consoleMatch) {
      const customerName = decodeURIComponent(consoleMatch[1]);
      const targetCustomer: PlutusCustomer = customers.find((c) => c.customer_name === customerName) || {
        customer_name: customerName,
        alias: customerName,
        group_name: '',
        product_name: currentProjectName,
      };
      handleOpenCustomerConsole(targetCustomer);
    }
    if (location.pathname.includes('/version/create')) {
      setActiveTab('versions');
      if (versions.length > 0 && !selectedVersion) {
        setSelectedVersion(versions[0]);
      }
      setPushModalVisible(true);
    }
  }, [location.pathname, customers, versions]);

  // 触发版本下发
  const handlePushVersion = async () => {
    try {
      const values = await pushForm.validateFields();
      const versionId = values.version_id || selectedVersion?.version_id;
      const versionName =
        versions.find((v) => v.version_id === versionId)?.version_name || selectedVersion?.version_name;
      await plutusApi.pushVersion({
        ...values,
        productName: currentProjectName,
        versionName,
        versionID: versionId,
      });
      feedback.message.success('版本下发任务已发起');
      setPushModalVisible(false);
      setSelectedVersion(null);
      pushForm.resetFields();
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '下发版本失败');
    }
  };

  const handleRollbackCustomer = async (r: PlutusCustomer) => {
    try {
      await plutusApi.deployRollback(currentProjectName, r.customer_name);
      feedback.message.success(`已发起客户 [${r.customer_name}] 的版本回滚`);
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '版本回滚失败');
    }
  };

  const handleRetryCustomer = async (r: PlutusCustomer) => {
    try {
      await plutusApi.deployRetry(currentProjectName, r.customer_name);
      feedback.message.success(`已发起客户 [${r.customer_name}] 的发布重试`);
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '发布重试失败');
    }
  };

  const handleUninstallCustomer = async (r: PlutusCustomer) => {
    try {
      await plutusApi.deployUninstall(currentProjectName, r.customer_name);
      feedback.message.success(`已发起客户 [${r.customer_name}] 的环境卸载`);
      loadData();
    } catch (err: unknown) {
      feedback.message.error(err instanceof Error ? err.message : '环境卸载失败');
    }
  };

  // 客户列表表格列
  const customerColumns: ColumnsType<PlutusCustomer> = [
    {
      title: '客户名称',
      dataIndex: 'customer_name',
      key: 'name',
      render: (v, r) => (
        <div>
          <Text strong>{v}</Text>
          {r.alias && <Text type="secondary" style={{ marginLeft: 8 }}>({r.alias})</Text>}
        </div>
      ),
    },
    {
      title: '所属分组',
      dataIndex: 'group_name',
      key: 'group',
      render: (g) => g ? <Tag color="blue">{g}</Tag> : <Tag>未分组</Tag>,
    },
    {
      title: '目标集群 / 命名空间',
      key: 'cluster',
      render: (_, r) => (
        <span>
          {r.cluster_id || '-'} / <Text code>{r.namespace || 'default'}</Text>
        </span>
      ),
    },
    {
      title: '当前运行版本',
      dataIndex: 'current_version',
      key: 'version',
      render: (ver) => ver ? <Tag color="green">{ver}</Tag> : <Tag color="orange">未部署</Tag>,
    },
    {
      title: '健康状态',
      dataIndex: 'status',
      key: 'status',
      render: (s) => (
        <Tag color={s === 'running' || s === 'healthy' ? 'success' : 'processing'}>
          {String(s || '在线')}
        </Tag>
      ),
    },
    {
      title: '操作',
      key: 'action',
      render: (_, r) => (
        <Space size="small">
          <Button
            type="link"
            size="small"
            onClick={() => handleOpenCustomerConsole(r)}
          >
            控制台
          </Button>
          <Dropdown
            menu={{
              items: [
                {
                  key: 'edit',
                  label: '编辑客户',
                  onClick: () => {
                    setEditingCustomer(r);
                    customerForm.setFieldsValue({
                      customer_name: r.customer_name,
                      alias: r.alias || '',
                      group_name: r.group_name || undefined,
                      cluster_id: r.cluster_id || '',
                      namespace: r.namespace || '',
                      description: r.description || '',
                    });
                    setCreateCustomerVisible(true);
                  },
                },
                {
                  key: 'retry',
                  label: '重试发布',
                  onClick: () => handleRetryCustomer(r),
                },
                {
                  key: 'rollback',
                  label: '回滚版本',
                  onClick: () => {
                    feedback.modal?.confirm({
                      title: `确认回滚客户 [${r.customer_name}] 的版本？`,
                      content: '将回滚至上一稳定交付版本。',
                      onOk: () => handleRollbackCustomer(r),
                    });
                  },
                },
                {
                  type: 'divider',
                },
                {
                  key: 'uninstall',
                  danger: true,
                  label: '卸载环境',
                  onClick: () => {
                    feedback.modal?.confirm({
                      title: `确认卸载客户 [${r.customer_name}] 的环境？`,
                      content: '将清理该客户命名空间下的所有交付部署资源。',
                      okButtonProps: { danger: true },
                      onOk: () => handleUninstallCustomer(r),
                    });
                  },
                },
                {
                  key: 'remove',
                  danger: true,
                  label: '移除客户',
                  onClick: () => {
                    feedback.modal?.confirm({
                      title: `确认移除客户 [${r.customer_name}]？`,
                      content: '移除后将停止该客户的私有化版本持续交付追踪。',
                      okButtonProps: { danger: true },
                      onOk: async () => {
                        await plutusApi.deleteCustomer(currentProjectName, r.customer_name);
                        feedback.message.success('已移除客户');
                        loadData();
                      },
                    });
                  },
                },
              ],
            }}
          >
            <Button type="link" size="small">
              更多 <DownOutlined style={{ fontSize: 10 }} />
            </Button>
          </Dropdown>
        </Space>
      ),
    },
  ];

  // 版本列表表格列
  const versionColumns: ColumnsType<PlutusVersion> = [
    {
      title: '版本号',
      dataIndex: 'version_name',
      key: 'version_name',
      render: (v) => <Text strong code>{v}</Text>,
    },
    {
      title: '描述',
      dataIndex: 'desc',
      key: 'desc',
      render: (d) => d || '-',
    },
    {
      title: '包含微服务数',
      key: 'services',
      render: (_, r) => <Tag color="purple">{r.services?.length || 0} 个服务</Tag>,
    },
    {
      title: '创建人',
      dataIndex: 'creator',
      key: 'creator',
      render: (c) => c || '系统',
    },
    {
      title: '操作',
      key: 'action',
      render: (_, r) => (
        <Space size="small">
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => void handleViewVersionDetail(r)}
          >
            详情
          </Button>
          <Button
            type="link"
            size="small"
            onClick={() => void handleInspectVersionKeys(r)}
          >
            变量 Key
          </Button>
          <Button
            type="link"
            size="small"
            icon={<SendOutlined />}
            onClick={() => {
              setSelectedVersion(r);
              setPushModalVisible(true);
            }}
          >
            下发到客户组
          </Button>
          <Popconfirm
            title={`确认删除交付版本 [${r.version_name}]？`}
            onConfirm={() => void handleDeleteVersion(r)}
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

  // 操作审计表格列
  const logColumns: ColumnsType<PlutusOperationLog> = [
    { title: '操作人', dataIndex: 'username', key: 'username', width: 140 },
    { title: '动作', dataIndex: 'action', key: 'action', width: 160 },
    { title: '目标对象', dataIndex: 'target', key: 'target', width: 220 },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (s) => <Tag color={s === 'success' ? 'success' : 'processing'}>{s || '成功'}</Tag>,
    },
    {
      title: '时间',
      dataIndex: 'time',
      key: 'time',
      render: (t) => (t ? new Date(t * 1000).toLocaleString() : '-'),
    },
  ];

  return (
    <div style={{ padding: '20px 24px', backgroundColor: '#f5f7fa', minHeight: 'calc(100vh - 110px)' }}>
      {/* 顶部标题与项目切换 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <Title level={4} style={{ margin: 0, fontWeight: 600, color: '#1f2d3d' }}>
            端到端价值流交付中心 (Plutus)
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            面向多客户、私有化环境与定制化分发版本的端到端版本交付与状态管控
          </Text>
        </div>

        <Space wrap>
          <Select
            style={{ width: 200 }}
            value={currentProjectName}
            onChange={(p) => setCurrentProject(p)}
            options={Array.from(
              new Map(
                [
                  ...projects.map((p) => [p.name, { label: p.alias || p.name, value: p.name }] as const),
                  ...productList.map((p) => [p.product_name, { label: p.product_name, value: p.product_name }] as const),
                ]
              ).values()
            )}
            placeholder="选择项目 / 产品"
          />
          <Button icon={<PlusOutlined />} onClick={() => setProductModalOpen(true)}>
            新建产品
          </Button>
          <Button onClick={() => void handleViewProductResources()} disabled={!currentProjectName}>
            产品资源
          </Button>
          {currentProjectName && productList.some((p) => p.product_name === currentProjectName) && (
            <Popconfirm
              title={`确定删除交付产品 [${currentProjectName}]？`}
              onConfirm={() => void handleDeleteProduct()}
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true }}
            >
              <Button danger icon={<DeleteOutlined />}>
                删除产品
              </Button>
            </Popconfirm>
          )}
          <Button icon={<ReloadOutlined />} onClick={loadData} loading={loading}>
            刷新
          </Button>
        </Space>
      </div>

      {/* 社区版模式提示 Banner */}
      {!enterpriseServiceAvailable && (
        <Alert
          type="info"
          showIcon
          icon={<InfoCircleOutlined />}
          style={{ marginBottom: 16 }}
          title="当前处于社区就绪模式 (Plutus 交付能力已就绪)"
          description={
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <span>
                当前环境检测到未挂载闭源 Plutus 微服务后端。界面已对齐官方完整数据模型与操作契约，您也可以无缝使用原生工作流与发布计划体验持续交付。
              </span>
              <Space>
                <Button size="small" type="primary" ghost icon={<BranchesOutlined />} onClick={() => navigate('/v1/releaseWorkflow')}>
                  前往工作流交付
                </Button>
                <Button size="small" icon={<ScheduleOutlined />} onClick={() => navigate('/v1/releasePlan')}>
                  前往发布计划
                </Button>
              </Space>
            </div>
          }
        />
      )}

      {/* 核心指标统计 */}
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={6}>
          <Card size="small" variant="borderless">
            <Statistic
              title="已纳管交付客户"
              value={customers.length}
              prefix={<TeamOutlined style={{ color: '#1677ff' }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={6}>
          <Card size="small" variant="borderless">
            <Statistic
              title="客户分组数"
              value={groups.length}
              prefix={<AppstoreOutlined style={{ color: '#52c41a' }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={6}>
          <Card size="small" variant="borderless">
            <Statistic
              title="纳管发布版本"
              value={versions.length}
              prefix={<RocketOutlined style={{ color: '#722ed1' }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={6}>
          <Card size="small" variant="borderless">
            <Statistic
              title="在线集群与环境"
              value={customers.filter((c) => c.status === 'running' || c.status === 'healthy').length}
              prefix={<CloudServerOutlined style={{ color: '#fa8c16' }} />}
            />
          </Card>
        </Col>
      </Row>

      {/* 核心业务标签页 */}
      <Card variant="borderless" styles={{ body: { padding: '12px 20px' } }}>
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'board',
              label: (
                <span>
                  <AppstoreOutlined /> 交付大盘
                </span>
              ),
              children: (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
                    <Text strong>客户分组与版本同步拓扑</Text>
                    <Button
                      type="primary"
                      size="small"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        setEditingGroup(null);
                        groupForm.resetFields();
                        setCreateGroupVisible(true);
                      }}
                    >
                      新建分组
                    </Button>
                  </div>

                  <Row gutter={[16, 16]}>
                    {groups.map((g) => (
                      <Col xs={24} sm={12} md={8} key={g.group_id || g.group_name}>
                        <Card
                          size="small"
                          title={
                            <Space>
                              <TeamOutlined style={{ color: '#1677ff' }} />
                              <span>{g.group_name}</span>
                            </Space>
                          }
                          extra={
                            <Space size={4}>
                              <Tag color="blue">{g.customer_count ?? g.customers?.length ?? 0} 个客户</Tag>
                              <Button
                                type="text"
                                size="small"
                                icon={<EyeOutlined />}
                                title="版本预览"
                                onClick={() => void handlePreviewGroupVersions(g)}
                              />
                              <Button
                                type="text"
                                size="small"
                                icon={<EditOutlined />}
                                title="编辑分组"
                                onClick={() => {
                                  setEditingGroup(g);
                                  groupForm.setFieldsValue({
                                    group_name: g.group_name,
                                    description: g.description || '',
                                  });
                                  setCreateGroupVisible(true);
                                }}
                              />
                              <Popconfirm
                                title={`确定删除分组 [${g.group_name}]？`}
                                onConfirm={() => void handleDeleteGroup(g)}
                                okText="删除"
                                cancelText="取消"
                              >
                                <Button type="text" size="small" danger icon={<DeleteOutlined />} title="删除分组" />
                              </Popconfirm>
                            </Space>
                          }
                        >
                          <Paragraph type="secondary" ellipsis={{ rows: 2 }} style={{ minHeight: 40 }}>
                            {g.description || '暂无分组描述信息'}
                          </Paragraph>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Text type="secondary" style={{ fontSize: 12 }}>
                              包含客户: {(g.customers || []).slice(0, 3).join(', ') || '暂无客户'}
                            </Text>
                            <Button
                              size="small"
                              type="link"
                              onClick={() => handleOpenDistributeForGroup(g)}
                            >
                              配置分发
                            </Button>
                          </div>
                        </Card>
                      </Col>
                    ))}
                    {groups.length === 0 && (
                      <Col span={24}>
                        <div style={{ padding: '32px 0', textAlign: 'center', color: '#8c8c8c' }}>
                          暂无客户分组，点击右上角「新建分组」开启多租户定制化交付
                        </div>
                      </Col>
                    )}
                  </Row>
                </div>
              ),
            },
            {
              key: 'customers',
              label: (
                <span>
                  <TeamOutlined /> 客户管理
                </span>
              ),
              children: (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        setEditingCustomer(null);
                        customerForm.resetFields();
                        setCreateCustomerVisible(true);
                      }}
                    >
                      添加客户
                    </Button>
                  </div>
                  <Table
                    columns={customerColumns}
                    dataSource={customers}
                    rowKey={(r) => r.customer_name || 'cust'}
                    loading={loading}
                    pagination={{ pageSize: 10 }}
                  />
                </div>
              ),
            },
            {
              key: 'versions',
              label: (
                <span>
                  <RocketOutlined /> 交付版本库
                </span>
              ),
              children: (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        versionForm.resetFields();
                        setCreateVersionVisible(true);
                      }}
                    >
                      新建交付版本
                    </Button>
                  </div>
                  <Table
                    columns={versionColumns}
                    dataSource={versions}
                    rowKey={(r) => r.version_id || r.version_name || 'ver'}
                    loading={loading}
                    pagination={{ pageSize: 10 }}
                  />
                </div>
              ),
            },
            {
              key: 'logs',
              label: (
                <span>
                  <HistoryOutlined /> 交付审计日志
                </span>
              ),
              children: (
                <Table
                  columns={logColumns}
                  dataSource={logs}
                  rowKey={(r) => r.id || `${r.customer_name || 'c'}_${r.time || 't'}`}
                  loading={loading}
                  pagination={{ pageSize: 15 }}
                />
              ),
            },
          ]}
        />
      </Card>

      {/* 新建/编辑客户 Modal */}
      <Modal
        title={editingCustomer ? `编辑客户: ${editingCustomer.customer_name}` : '添加交付客户'}
        open={createCustomerVisible}
        onOk={handleSaveCustomer}
        onCancel={() => {
          setCreateCustomerVisible(false);
          setEditingCustomer(null);
        }}
        destroyOnHidden
      >
        <Form form={customerForm} layout="vertical">
          <Form.Item name="customer_name" label="客户标识 (唯一 Code)" rules={[{ required: true, message: '请输入客户标识' }]}>
            <Input placeholder="例如: alipay-prod" disabled={Boolean(editingCustomer)} />
          </Form.Item>
          <Form.Item name="alias" label="客户显示名称">
            <Input placeholder="例如: 支付宝专有云生产" />
          </Form.Item>
          <Form.Item name="group_name" label="所属分组">
            <Select placeholder="选择客户分组" allowClear options={groups.map((g) => ({ label: g.group_name, value: g.group_name }))} />
          </Form.Item>
          <Form.Item name="cluster_id" label="目标集群 ID">
            <Input placeholder="例如: local" />
          </Form.Item>
          <Form.Item name="namespace" label="命名空间">
            <Input placeholder="例如: prod" />
          </Form.Item>
          <Form.Item name="description" label="备注说明">
            <Input.TextArea rows={3} placeholder="输入客户私有化部署要求或网络限制等" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 新建/编辑客户分组 Modal */}
      <Modal
        title={editingGroup ? `编辑客户分组: ${editingGroup.group_name}` : '新建客户分组'}
        open={createGroupVisible}
        onOk={handleSaveGroup}
        onCancel={() => {
          setCreateGroupVisible(false);
          setEditingGroup(null);
        }}
        destroyOnHidden
      >
        <Form form={groupForm} layout="vertical">
          <Form.Item name="group_name" label="分组名称" rules={[{ required: true, message: '请输入分组名称' }]}>
            <Input placeholder="例如: 金融私有云组" />
          </Form.Item>
          <Form.Item name="description" label="分组描述">
            <Input.TextArea rows={3} placeholder="输入分组业务定位或环境特征" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 分组版本预览 Modal */}
      <Modal
        title={`分组版本预览: ${groupPreviewData.groupName}`}
        open={groupPreviewOpen}
        onCancel={() => setGroupPreviewOpen(false)}
        footer={[
          <Button key="close" type="primary" onClick={() => setGroupPreviewOpen(false)}>
            关闭
          </Button>,
        ]}
        width={640}
      >
        {groupPreviewData.versions ? (
          <pre
            style={{
              background: '#f8fafc',
              padding: 14,
              borderRadius: 6,
              fontSize: 12,
              maxHeight: 400,
              overflow: 'auto',
              margin: 0,
            }}
          >
            {JSON.stringify(groupPreviewData.versions, null, 2)}
          </pre>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无关联可下发版本" />
        )}
      </Modal>

      {/* RenderSet 变量差量部署 Modal */}
      <Modal
        title={`RenderSet 差量部署: ${currentCustomer?.customer_name || ''}`}
        open={renderSetDeployOpen}
        onOk={handleSubmitRenderSetDeploy}
        onCancel={() => setRenderSetDeployOpen(false)}
        confirmLoading={deployingRenderSet}
        okText="确认下发"
        cancelText="取消"
        width={680}
        destroyOnHidden
      >
        <Input.TextArea
          rows={14}
          value={renderSetJson}
          onChange={(e) => setRenderSetJson(e.target.value)}
          style={{ fontFamily: 'monospace', fontSize: 12 }}
        />
      </Modal>

      {/* 下发版本 Modal */}
      <Modal
        title={selectedVersion ? `下发版本 [${selectedVersion.version_name}]` : '批量配置下发到客户组'}
        open={pushModalVisible}
        onOk={handlePushVersion}
        onCancel={() => {
          setPushModalVisible(false);
          setSelectedVersion(null);
        }}
        destroyOnHidden
      >
        <Form form={pushForm} layout="vertical">
          <Form.Item name="group_name" label="目标客户分组" rules={[{ required: true, message: '请选择下发分组' }]}>
            <Select placeholder="选择下发分组" options={groups.map((g) => ({ label: g.group_name, value: g.group_name }))} />
          </Form.Item>
          <Form.Item
            name="version_id"
            label="下发版本"
            initialValue={selectedVersion?.version_id}
            rules={[{ required: true, message: '请选择下发版本' }]}
          >
            <Select
              placeholder="选择待下发的交付版本"
              options={versions.map((v) => ({ label: `${v.version_name} (${v.version_id})`, value: v.version_id }))}
              onChange={(val) => {
                const found = versions.find((v) => v.version_id === val);
                if (found) setSelectedVersion(found);
              }}
            />
          </Form.Item>
          <Form.Item name="deploy_type" label="部署模式" initialValue="byRenderSet">
            <Select
              options={[
                { label: 'RenderSet 变量差量部署', value: 'byRenderSet' },
                { label: '全量历史版本回溯部署', value: 'byHistory' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* 客户控制台 Drawer */}
      <Drawer
        title={
          <Space>
            <CloudServerOutlined style={{ color: '#0066ff' }} />
            <span>客户控制台: {currentCustomer?.customer_name}</span>
          </Space>
        }
        open={consoleDrawerVisible}
        onClose={() => setConsoleDrawerVisible(false)}
        size={720}
        destroyOnHidden
        extra={
          currentCustomer && (
            <Space wrap>
              <Button
                size="small"
                icon={<DownloadOutlined />}
                onClick={() => void handleDownloadLicense(currentCustomer)}
              >
                下载 License
              </Button>
              <Button
                size="small"
                onClick={() => void handleCheckCustomerVersion(currentCustomer)}
              >
                版本校验
              </Button>
              <Button
                size="small"
                type="primary"
                onClick={() => void handleOpenRenderSetDeploy(currentCustomer)}
              >
                RenderSet 部署
              </Button>
              <Button size="small" onClick={() => handleRetryCustomer(currentCustomer)}>
                重试发布
              </Button>
              <Button size="small" onClick={() => handleRollbackCustomer(currentCustomer)}>
                回滚版本
              </Button>
              <Button size="small" danger onClick={() => handleUninstallCustomer(currentCustomer)}>
                卸载环境
              </Button>
            </Space>
          )
        }
      >
        {currentCustomer && (
          <Space orientation="vertical" style={{ width: '100%' }} size={16}>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="客户标识">{currentCustomer.customer_name}</Descriptions.Item>
              <Descriptions.Item label="所属项目">{currentProjectName}</Descriptions.Item>
              <Descriptions.Item label="当前状态">
                <Tag color={currentCustomer.status === 'running' || currentCustomer.status === 'healthy' ? 'success' : 'processing'}>
                  {String(currentCustomer.status || '在线')}
                </Tag>
                {customerEnvStatus && (
                  <Tag icon={<CheckCircleOutlined />} color="blue" style={{ marginLeft: 4 }}>
                    环境连通: {customerEnvStatus}
                  </Tag>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="描述说明">{currentCustomer.description || '-'}</Descriptions.Item>
            </Descriptions>

            <Tabs
              defaultActiveKey="workloads"
              items={[
                {
                  key: 'workloads',
                  label: `工作负载 (${customerWorkloads.length})`,
                  children: (
                    <Table
                      size="small"
                      dataSource={customerWorkloads as Record<string, unknown>[]}
                      loading={consoleLoading}
                      rowKey={(r) => String(r.name || r.workload_name || 'wl')}
                      pagination={false}
                      columns={[
                        { title: '负载名称', dataIndex: 'name', key: 'name', render: (v, r) => String(v || r.workload_name || '-') },
                        { title: '类型', dataIndex: 'type', key: 'type', render: (v) => <Tag>{String(v || 'Deployment')}</Tag> },
                        { title: '镜像版本', dataIndex: 'images', key: 'images', ellipsis: true, render: (v) => <Text code style={{ fontSize: 11 }}>{Array.isArray(v) ? v.join(', ') : String(v || '-')}</Text> },
                        {
                          title: '操作',
                          key: 'action',
                          width: 96,
                          render: (_, r) => {
                            const wName = String(r.name || r.workload_name || '');
                            const wType = String(r.type || 'Deployment');
                            return wName ? (
                              <Popconfirm
                                title={`确定重启工作负载 [${wName}]？`}
                                onConfirm={() => void handleRestartWorkload(wName, wType)}
                                okText="重启"
                                cancelText="取消"
                              >
                                <Button type="link" size="small" icon={<ReloadOutlined />}>
                                  重启
                                </Button>
                              </Popconfirm>
                            ) : '-';
                          },
                        },
                      ]}
                      locale={{ emptyText: '当前客户环境暂未同步到工作负载' }}
                    />
                  ),
                },
                {
                  key: 'pods',
                  label: `Pod 实例 (${customerPods.length})`,
                  children: (
                    <Table
                      size="small"
                      dataSource={customerPods as Record<string, unknown>[]}
                      loading={consoleLoading}
                      rowKey={(r) => String(r.name || r.pod_name || 'pod')}
                      pagination={false}
                      columns={[
                        { title: 'Pod 名称', dataIndex: 'name', key: 'name', render: (v, r) => String(v || r.pod_name || '-') },
                        { title: '状态', dataIndex: 'status', key: 'status', render: (v) => <Tag color={v === 'Running' ? 'success' : 'default'}>{String(v || 'Running')}</Tag> },
                        { title: '重启次数', dataIndex: 'restart_count', key: 'restart_count', render: (v) => String(v ?? 0) },
                        {
                          title: '容器运维',
                          key: 'ops',
                          width: 165,
                          render: (_, r) => {
                            const pName = String(r.name || r.pod_name || '');
                            const containerList: string[] = Array.isArray(r.containers)
                              ? (r.containers as Array<string | { name?: string }>).map((c) =>
                                  typeof c === 'string' ? c : String(c?.name || '')
                                ).filter(Boolean)
                              : [];
                            const defaultContainer = containerList[0] || String(r.container_name || 'default');
                            const containers = containerList.length > 0 ? containerList : [defaultContainer];
                            return pName ? (
                              <Space size={4}>
                                <Button
                                  type="link"
                                  size="small"
                                  icon={<FileTextOutlined />}
                                  onClick={() =>
                                    setPodOpsModal({
                                      mode: 'logs',
                                      podName: pName,
                                      containers,
                                      containerName: defaultContainer,
                                    })
                                  }
                                >
                                  日志
                                </Button>
                                <Button
                                  type="link"
                                  size="small"
                                  icon={<CodeOutlined />}
                                  onClick={() =>
                                    setPodOpsModal({
                                      mode: 'exec',
                                      podName: pName,
                                      containers,
                                      containerName: defaultContainer,
                                    })
                                  }
                                >
                                  终端
                                </Button>
                              </Space>
                            ) : '-';
                          },
                        },
                      ]}
                      locale={{ emptyText: '当前客户环境暂无 Pod 运行实例' }}
                    />
                  ),
                },
                {
                  key: 'helm',
                  label: `Helm 服务 (${customerHelmServices.length})`,
                  children: (
                    <Table
                      size="small"
                      dataSource={customerHelmServices as Array<Record<string, unknown>>}
                      loading={consoleLoading}
                      rowKey={(r, idx) => String(r.service_name || r.name || idx)}
                      pagination={{ pageSize: 8 }}
                      columns={[
                        { title: '服务名称', dataIndex: 'service_name', key: 'service_name', render: (v, r) => String(v || r.name || '-') },
                        { title: 'Chart 版本', dataIndex: 'chart_version', key: 'chart_version', render: (v, r) => <Tag>{String(v || r.version || '-')}</Tag> },
                      ]}
                      locale={{ emptyText: '暂无客户 Helm 服务信息' }}
                    />
                  ),
                },
                {
                  key: 'history',
                  label: `部署历史 (${customerHistory.length})`,
                  children: (
                    <Table
                      size="small"
                      dataSource={customerHistory as Array<Record<string, unknown>>}
                      loading={consoleLoading}
                      rowKey={(r, idx) => String(r.id || r.version_id || idx)}
                      pagination={{ pageSize: 8 }}
                      columns={[
                        { title: '版本号', dataIndex: 'version_name', key: 'version', render: (v, r) => <Tag color="blue">{String(v || r.version || '-')}</Tag> },
                        { title: '部署状态', dataIndex: 'status', key: 'status', render: (v) => <Tag>{String(v || '-')}</Tag> },
                        { title: '操作人', dataIndex: 'creator', key: 'creator', render: (v) => String(v || '-') },
                        {
                          title: '时间',
                          dataIndex: 'create_time',
                          key: 'time',
                          render: (t) => (t ? new Date(Number(t) * 1000).toLocaleString() : '-'),
                        },
                        {
                          title: '操作',
                          key: 'action',
                          width: 110,
                          render: (_, r) => (
                            <Popconfirm
                              title="确认按此历史记录重新部署？"
                              onConfirm={() => void handleDeployByHistory(r)}
                              okText="重新部署"
                              cancelText="取消"
                            >
                              <Button type="link" size="small" icon={<HistoryOutlined />}>
                                回溯部署
                              </Button>
                            </Popconfirm>
                          ),
                        },
                      ]}
                      locale={{ emptyText: '暂无客户交付部署历史' }}
                    />
                  ),
                },
                {
                  key: 'renderset',
                  label: 'RenderSet 变量',
                  children: customerRenderSet ? (
                    <pre
                      style={{
                        background: '#0f172a',
                        color: '#e2e8f0',
                        padding: 14,
                        borderRadius: 6,
                        fontSize: 12,
                        maxHeight: 360,
                        overflow: 'auto',
                        margin: 0,
                      }}
                    >
                      {JSON.stringify(customerRenderSet, null, 2)}
                    </pre>
                  ) : (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无当前 RenderSet 配置信息" />
                  ),
                },
                {
                  key: 'config',
                  label: '客户配置',
                  children: customerConfigData ? (
                    <pre
                      style={{
                        background: '#f8fafc',
                        padding: 14,
                        borderRadius: 6,
                        fontSize: 12,
                        maxHeight: 360,
                        overflow: 'auto',
                        margin: 0,
                      }}
                    >
                      {JSON.stringify(customerConfigData, null, 2)}
                    </pre>
                  ) : (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无客户配置快照数据" />
                  ),
                },
              ]}
            />
          </Space>
        )}
      </Drawer>

      {/* 新建交付版本 Modal */}
      <Modal
        title="新建交付版本"
        open={createVersionVisible}
        onOk={handleCreateVersion}
        onCancel={() => setCreateVersionVisible(false)}
        destroyOnHidden
      >
        <Form form={versionForm} layout="vertical">
          <Form.Item name="version_name" label="版本号" rules={[{ required: true, message: '请输入版本号' }]}>
            <Input placeholder="例如: v5.0.0-rc1" />
          </Form.Item>
          <Form.Item name="label" label="版本标签 (Label)">
            <Input placeholder="例如: stable 或 enterprise" />
          </Form.Item>
          <Form.Item name="desc" label="版本说明">
            <Input.TextArea rows={3} placeholder="描述该交付版本包含的服务变更与适配说明" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 交付版本详情 Modal */}
      <Modal
        title={`交付版本详情: ${versionDetailData?.version_name || ''}`}
        open={versionDetailOpen}
        onCancel={() => setVersionDetailOpen(false)}
        footer={[
          <Button key="close" type="primary" onClick={() => setVersionDetailOpen(false)}>
            关闭
          </Button>,
        ]}
        width={680}
        destroyOnHidden
      >
        {versionDetailData ? (
          <pre
            style={{
              background: '#f8fafc',
              padding: 14,
              borderRadius: 6,
              fontSize: 12,
              maxHeight: 420,
              overflow: 'auto',
              margin: 0,
            }}
          >
            {JSON.stringify(versionDetailData, null, 2)}
          </pre>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无版本详情" />
        )}
      </Modal>

      {/* 客户 Pod 实时日志 / Web Terminal Modal */}
      <Modal
        title={
          <Space>
            {podOpsModal.mode === 'exec' ? <CodeOutlined style={{ color: '#0066ff' }} /> : <FileTextOutlined style={{ color: '#0066ff' }} />}
            <span>
              {podOpsModal.mode === 'exec' ? '客户环境 Pod Web 终端' : '客户环境 Pod 实时日志'}: {podOpsModal.podName}
            </span>
            {podOpsModal.containers.length > 1 && (
              <Select
                size="small"
                style={{ width: 160 }}
                value={podOpsModal.containerName}
                onChange={(val) => setPodOpsModal((prev) => ({ ...prev, containerName: val }))}
                options={podOpsModal.containers.map((c) => ({ label: c, value: c }))}
              />
            )}
          </Space>
        }
        open={Boolean(podOpsModal.mode)}
        onCancel={() => setPodOpsModal({ mode: null, podName: '', containers: [], containerName: '' })}
        footer={null}
        width={920}
        destroyOnHidden
      >
        {currentCustomer && podOpsModal.mode === 'logs' && (
          <LogViewer
            height={460}
            streamUrl={plutusApi.getCustomerPodLogUrl(podOpsModal.podName, podOpsModal.containerName, {
              productName: currentProjectName,
              customerName: currentCustomer.customer_name,
              tails: 5000,
            })}
          />
        )}
        {currentCustomer && podOpsModal.mode === 'exec' && (
          <PodTerminal
            height={460}
            podName={podOpsModal.podName}
            containerName={podOpsModal.containerName}
            customWsUrl={plutusApi.getCustomerPodExecWsUrl(podOpsModal.podName, podOpsModal.containerName, {
              productName: currentProjectName,
              customerName: currentCustomer.customer_name,
              token: token || '',
            })}
          />
        )}
      </Modal>

      {/* 新建交付产品 Modal */}
      <Modal
        title="新建交付产品"
        open={productModalOpen}
        onOk={handleCreateProduct}
        onCancel={() => setProductModalOpen(false)}
        destroyOnHidden
      >
        <Form form={productForm} layout="vertical">
          <Form.Item
            name="product_name"
            label="产品名称"
            rules={[{ required: true, message: '请输入交付产品名称' }]}
          >
            <Input placeholder="例如: my-enterprise-product" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 产品资源概览 Modal */}
      <Modal
        title={`产品交付资源概览: ${currentProjectName}`}
        open={productResourcesModal.open}
        onCancel={() => setProductResourcesModal({ open: false, data: null })}
        footer={[
          <Button key="close" type="primary" onClick={() => setProductResourcesModal({ open: false, data: null })}>
            关闭
          </Button>,
        ]}
        width={680}
        destroyOnHidden
      >
        {productResourcesModal.data ? (
          <pre
            style={{
              background: '#f8fafc',
              padding: 14,
              borderRadius: 6,
              fontSize: 12,
              maxHeight: 420,
              overflow: 'auto',
              margin: 0,
            }}
          >
            {JSON.stringify(productResourcesModal.data, null, 2)}
          </pre>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无关联产品资源" />
        )}
      </Modal>

      {/* 版本渲染变量 Keys Modal */}
      <Modal
        title={`版本渲染变量 Key 列表: ${versionKeysModal.versionName}`}
        open={versionKeysModal.open}
        onCancel={() => setVersionKeysModal({ open: false, versionName: '', keys: [] })}
        footer={[
          <Button key="close" type="primary" onClick={() => setVersionKeysModal({ open: false, versionName: '', keys: [] })}>
            关闭
          </Button>,
        ]}
        destroyOnHidden
      >
        {versionKeysModal.keys.length > 0 ? (
          <Space wrap>
            {versionKeysModal.keys.map((k) => (
              <Tag key={k} color="blue">
                {k}
              </Tag>
            ))}
          </Space>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="该版本暂无声明渲染变量 Key" />
        )}
      </Modal>
    </div>
  );
};

export default PlutusDeliveryPage;
