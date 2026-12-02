import React, { useEffect, useState } from 'react';
import { Modal, Tabs, Tree, Table, Empty, Spin, Row, Col, Typography, Tag, Space } from 'antd';
import type { DataNode } from 'antd/es/tree';
import { bluekingApi, type BlueKingHost, type BlueKingTopologyNode } from '../../api/blueking';
import { feedback } from '../../utils/feedback';

const { Text } = Typography;

export interface BlueKingSelectedTarget {
  ip_list: Array<{ bk_cloud_id: number; ip: string }>;
  topo_node_list: Array<{ id: number | string; node_type: string; name?: string }>;
}

interface Props {
  open: boolean;
  toolId: string;
  businessId: string;
  initialSelection?: BlueKingSelectedTarget;
  onCancel: () => void;
  onConfirm: (selection: BlueKingSelectedTarget) => void;
}

const mapTopoToTree = (
  nodes: BlueKingTopologyNode[]
): Array<DataNode & { bkObjId: string; bkInstId: string | number; rawName: string }> =>
  (nodes || []).map((n) => ({
    key: `${n.bk_obj_id}::${n.bk_inst_id}`,
    title: `${n.bk_inst_name} (${n.bk_obj_name || n.bk_obj_id})`,
    bkObjId: n.bk_obj_id,
    bkInstId: n.bk_inst_id,
    rawName: n.bk_inst_name,
    children: n.child ? mapTopoToTree(n.child) : [],
  }));

/**
 * 蓝鲸任务执行目标主机选择器（对齐 official chunk 36: 静态-IP 选择 / 动态-拓扑选择）。
 */
export const BlueKingHostSelectorModal: React.FC<Props> = ({
  open,
  toolId,
  businessId,
  initialSelection,
  onCancel,
  onConfirm,
}) => {
  const [activeTab, setActiveTab] = useState<'static' | 'dynamic'>('static');
  const [topoLoading, setTopoLoading] = useState(false);
  const [topoNodes, setTopoNodes] = useState<
    Array<DataNode & { bkObjId: string; bkInstId: string | number; rawName: string }>
  >([]);
  const [hostsLoading, setHostsLoading] = useState(false);
  const [hosts, setHosts] = useState<BlueKingHost[]>([]);
  const [selectedIps, setSelectedIps] = useState<Array<{ bk_cloud_id: number; ip: string }>>([]);
  const [checkedTopoKeys, setCheckedTopoKeys] = useState<string[]>([]);

  useEffect(() => {
    if (!open || !toolId || !businessId) return;
    setSelectedIps(initialSelection?.ip_list || []);
    setCheckedTopoKeys(
      (initialSelection?.topo_node_list || []).map((n) => `${n.node_type}::${n.id}`)
    );

    let active = true;
    const loadTopo = async () => {
      setTopoLoading(true);
      try {
        let treeRaw = await bluekingApi.getBusinessTopology(toolId, businessId).catch(() => []);
        if (!Array.isArray(treeRaw) || treeRaw.length === 0) {
          const fallback = await bluekingApi.getTopology(toolId, businessId).catch(() => null);
          if (Array.isArray(fallback)) treeRaw = fallback as BlueKingTopologyNode[];
          else if (fallback && typeof fallback === 'object' && Array.isArray((fallback as { topology?: BlueKingTopologyNode[] }).topology)) {
            treeRaw = (fallback as { topology: BlueKingTopologyNode[] }).topology;
          }
        }
        if (!active) return;
        const mapped = mapTopoToTree(treeRaw);
        setTopoNodes(mapped);
      } catch (err: unknown) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : '获取蓝鲸业务拓扑失败';
        feedback.message.error(msg);
      } finally {
        if (active) setTopoLoading(false);
      }
    };
    loadTopo();
    return () => {
      active = false;
    };
  }, [open, toolId, businessId, initialSelection]);

  const handleSelectTopoNode = async (selectedKeys: React.Key[], info: { node: any }) => {
    if (selectedKeys.length === 0 || !info?.node) return;
    setHostsLoading(true);
    try {
      const list = await bluekingApi.listHostsByTopologyNode({
        toolId,
        businessId,
        instanceId: info.node.bkInstId,
        objectId: info.node.bkObjId,
      });
      setHosts(list);
    } catch {
      setHosts([]);
    } finally {
      setHostsLoading(false);
    }
  };

  const handleOk = () => {
    const topoNodeList: Array<{ id: number | string; node_type: string; name?: string }> = [];
    const walk = (
      nodes: Array<DataNode & { bkObjId: string; bkInstId: string | number; rawName: string }>
    ) => {
      nodes.forEach((n) => {
        if (checkedTopoKeys.includes(String(n.key))) {
          topoNodeList.push({
            id: n.bkInstId,
            node_type: n.bkObjId,
            name: n.rawName,
          });
        }
        if (n.children && n.children.length > 0) {
          walk(n.children as typeof nodes);
        }
      });
    };
    walk(topoNodes);

    onConfirm({
      ip_list: selectedIps,
      topo_node_list: topoNodeList,
    });
  };

  return (
    <Modal
      title="蓝鲸目标服务器选择"
      open={open}
      onOk={handleOk}
      onCancel={onCancel}
      okText="确认选择"
      cancelText="取消"
      width={840}
      destroyOnHidden
    >
      <Spin spinning={topoLoading}>
        <Tabs
          activeKey={activeTab}
          onChange={(k) => setActiveTab(k as 'static' | 'dynamic')}
          items={[
            {
              key: 'static',
              label: `静态-IP 选择 (${selectedIps.length})`,
              children: (
                <Row gutter={16}>
                  <Col span={8}>
                    <div
                      style={{
                        border: '1px solid #f0f0f0',
                        borderRadius: 6,
                        padding: 8,
                        maxHeight: 360,
                        overflow: 'auto',
                      }}
                    >
                      {topoNodes.length > 0 ? (
                        <Tree
                          treeData={topoNodes}
                          onSelect={handleSelectTopoNode}
                          defaultExpandAll
                        />
                      ) : (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无拓扑节点" />
                      )}
                    </div>
                  </Col>
                  <Col span={16}>
                    <Table<BlueKingHost>
                      rowKey={(r) => `${r.bk_cloud_id ?? 0}:${r.bk_host_innerip}`}
                      loading={hostsLoading}
                      size="small"
                      pagination={{ pageSize: 8 }}
                      dataSource={hosts}
                      rowSelection={{
                        selectedRowKeys: selectedIps.map((h) => `${h.bk_cloud_id}:${h.ip}`),
                        onChange: (_, rows) => {
                          setSelectedIps(
                            rows.map((r) => ({
                              bk_cloud_id: Number(r.bk_cloud_id ?? 0),
                              ip: r.bk_host_innerip,
                            }))
                          );
                        },
                      }}
                      columns={[
                        { title: '内网 IP', dataIndex: 'bk_host_innerip', key: 'ip' },
                        { title: '云区域 ID', dataIndex: 'bk_cloud_id', key: 'cloud', width: 90, render: (v) => v ?? 0 },
                        { title: '操作系统', dataIndex: 'bk_os_name', key: 'os', render: (v) => v || '-' },
                      ]}
                      locale={{
                        emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="请点击左侧拓扑节点加载主机列表" />,
                      }}
                    />
                  </Col>
                </Row>
              ),
            },
            {
              key: 'dynamic',
              label: `动态-拓扑选择 (${checkedTopoKeys.length})`,
              children: (
                <div
                  style={{
                    border: '1px solid #f0f0f0',
                    borderRadius: 6,
                    padding: 12,
                    maxHeight: 360,
                    overflow: 'auto',
                  }}
                >
                  {topoNodes.length > 0 ? (
                    <Tree
                      checkable
                      treeData={topoNodes}
                      checkedKeys={checkedTopoKeys}
                      onCheck={(checked) => {
                        const list = Array.isArray(checked) ? checked : checked.checked;
                        setCheckedTopoKeys(list.map(String));
                      }}
                      defaultExpandAll
                    />
                  ) : (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无动态拓扑树数据" />
                  )}
                </div>
              ),
            },
          ]}
        />
        <Space style={{ marginTop: 12 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            当前已选：
          </Text>
          <Tag color="blue">{selectedIps.length} 台静态 IP</Tag>
          <Tag color="cyan">{checkedTopoKeys.length} 个动态拓扑节点</Tag>
        </Space>
      </Spin>
    </Modal>
  );
};

export default BlueKingHostSelectorModal;
