import React, { useEffect, useState, useCallback } from 'react';
import {
  Drawer,
  Button,
  Space,
  Card,
  Tag,
  Typography,
  Alert,
  Select,
  Empty,
  Spin,
  Tooltip,
} from 'antd';
import {
  OrderedListOutlined,
  PlusOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
  SaveOutlined,
  ReloadOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import projectApi from '../../api/project';
import { serviceApi } from '../../api/service';
import { feedback } from '../../utils/feedback';

const { Text } = Typography;

export interface ServiceOrchestrationDrawerProps {
  open: boolean;
  projectName: string;
  isProduction: boolean;
  serviceNames: string[];
  onClose: () => void;
  onSaved?: () => void;
}

export const ServiceOrchestrationDrawer: React.FC<ServiceOrchestrationDrawerProps> = ({
  open,
  projectName,
  isProduction,
  serviceNames,
  onClose,
  onSaved,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [groups, setGroups] = useState<string[][]>([]);

  const loadOrchestration = useCallback(async () => {
    if (!projectName) return;
    setLoading(true);
    try {
      const detail = await projectApi.getProjectDetail(projectName);
      const rawGroups = isProduction ? detail.production_services : detail.services;
      const validSet = new Set(serviceNames);
      const seen = new Set<string>();

      // 过滤无效服务名并去重，保持后端编排顺序
      const normalized: string[][] = (Array.isArray(rawGroups) ? rawGroups : [])
        .map((grp) =>
          (Array.isArray(grp) ? grp : []).filter((svc) => {
            if (seen.has(svc)) return false;
            if (validSet.size > 0 && !validSet.has(svc)) return false;
            seen.add(svc);
            return true;
          })
        )
        .filter((grp) => grp.length > 0);

      // 将尚未出现在编排列表中的新服务归入末组
      const missing = serviceNames.filter((s) => !seen.has(s));
      if (missing.length > 0) {
        normalized.push(missing);
      }

      setGroups(normalized.length > 0 ? normalized : [[]]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '获取服务启动顺序失败';
      feedback.message.error(msg);
      setGroups(serviceNames.length > 0 ? [serviceNames] : [[]]);
    } finally {
      setLoading(false);
    }
  }, [projectName, isProduction, serviceNames]);

  useEffect(() => {
    if (open && projectName) {
      loadOrchestration();
    }
  }, [open, projectName, loadOrchestration]);

  const moveServiceToGroup = (serviceName: string, fromIdx: number, toIdx: number) => {
    setGroups((prev) => {
      const next = prev.map((g) => g.filter((s) => s !== serviceName));
      while (next.length <= toIdx) {
        next.push([]);
      }
      if (fromIdx === toIdx) return prev;
      next[toIdx].push(serviceName);
      return next;
    });
  };

  const handleAddStage = () => {
    setGroups((prev) => {
      if (prev.length > 0 && prev[prev.length - 1].length === 0) {
        feedback.message.info('当前最后一个启动阶段为空，请先移入服务');
        return prev;
      }
      return [...prev, []];
    });
  };

  const handleRemoveEmptyStage = (idx: number) => {
    setGroups((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async () => {
    const payload = groups.filter((g) => g.length > 0);
    if (payload.length === 0 && serviceNames.length > 0) {
      feedback.message.warning('至少需要保留一个非空启动阶段');
      return;
    }
    setSaving(true);
    try {
      if (isProduction) {
        await serviceApi.updateProductionServicesOrchestration(projectName, payload);
      } else {
        await serviceApi.updateServicesOrchestration(projectName, payload);
      }
      feedback.message.success('服务启动顺序已保存');
      onSaved?.();
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (err instanceof Error ? err.message : '') ||
        '保存服务启动顺序失败';
      feedback.message.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      title={
        <Space>
          <OrderedListOutlined style={{ color: '#0066ff' }} />
          <span>{isProduction ? '生产服务启动顺序编排' : '服务启动顺序编排'}</span>
        </Space>
      }
      placement="right"
      open={open}
      onClose={onClose}
      size={640}
      extra={
        <Space>
          <Button icon={<ReloadOutlined />} onClick={loadOrchestration} loading={loading}>
            刷新
          </Button>
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={handleSave}>
            保存编排
          </Button>
        </Space>
      }
    >
      <Alert
        type="info"
        showIcon
        title="同阶段内服务并发启动，阶段间按数字从小到大依次顺序启动"
        style={{ marginBottom: 16 }}
      />

      <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text type="secondary" style={{ fontSize: 13 }}>
          共 {serviceNames.length} 个服务，划分为 {groups.length} 个启动阶段
        </Text>
        <Button size="small" icon={<PlusOutlined />} onClick={handleAddStage}>
          添加启动顺序
        </Button>
      </div>

      <Spin spinning={loading}>
        {serviceNames.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无可编排的服务" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {groups.map((stageServices, stageIdx) => (
              <Card
                key={`stage-${stageIdx}`}
                size="small"
                variant="borderless"
                style={{ background: '#fafbfc', border: '1px solid #e8ecf1', borderRadius: 8 }}
                title={
                  <Space size={8}>
                    <Tag color="blue">启动顺序 {stageIdx + 1}</Tag>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      ({stageServices.length} 个服务并发)
                    </Text>
                  </Space>
                }
                extra={
                  stageServices.length === 0 && groups.length > 1 ? (
                    <Button
                      type="text"
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() => handleRemoveEmptyStage(stageIdx)}
                    >
                      移除空阶段
                    </Button>
                  ) : null
                }
              >
                {stageServices.length === 0 ? (
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    空阶段：可使用下方服务的阶段选择器将其移动到此启动顺序
                  </Text>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {stageServices.map((svc) => (
                      <div
                        key={svc}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          background: '#ffffff',
                          border: '1px solid #f0f0f0',
                          borderRadius: 6,
                        }}
                      >
                        <Text strong>{svc}</Text>
                        <Space size={6}>
                          <Tooltip title="提前到上一启动阶段">
                            <Button
                              size="small"
                              icon={<ArrowUpOutlined />}
                              disabled={stageIdx === 0}
                              onClick={() => moveServiceToGroup(svc, stageIdx, stageIdx - 1)}
                            />
                          </Tooltip>
                          <Tooltip title="延后到下一启动阶段">
                            <Button
                              size="small"
                              icon={<ArrowDownOutlined />}
                              onClick={() => moveServiceToGroup(svc, stageIdx, stageIdx + 1)}
                            />
                          </Tooltip>
                          <Select
                            size="small"
                            style={{ width: 132 }}
                            value={stageIdx}
                            onChange={(targetIdx) => moveServiceToGroup(svc, stageIdx, targetIdx)}
                            options={[
                              ...groups.map((_, idx) => ({
                                label: `启动顺序 ${idx + 1}`,
                                value: idx,
                              })),
                              {
                                label: `+ 新建阶段 ${groups.length + 1}`,
                                value: groups.length,
                              },
                            ]}
                          />
                        </Space>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </Spin>
    </Drawer>
  );
};

export default ServiceOrchestrationDrawer;
