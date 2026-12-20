import { MessageSquare, Database, GitBranch, Cpu, Eye, Send, Workflow, CheckCircle2, AlertCircle } from './animated-icons/lucide';

function PipelineVisualizer({ pipelineState }) {
    if (!pipelineState) return null;

    const stages = [
        { id: 'input', num: '01', title: 'Input', icon: <MessageSquare size={15} /> },
        { id: 'context', num: '02', title: 'Context', icon: <Database size={15} /> },
        { id: 'router', num: '03', title: 'Router', icon: <GitBranch size={15} /> },
        { id: 'exec', num: '04', title: 'Execution', icon: <Cpu size={15} /> },
        { id: 'reflect', num: '05', title: 'Reflection', icon: <Eye size={15} /> },
        { id: 'output', num: '06', title: 'Output', icon: <Send size={15} /> }
    ];

    return (
        <div className="pipeline-container">
            <h3 className="pipeline-section-title">
                <Workflow size={16} /> Current Pipeline Run
            </h3>
            <div className="pipeline-flow">
                {stages.map(stage => {
                    const data = pipelineState[stage.id] || { status: '', detail: '-', badge: '-' };
                    const status = data.status || 'idle';
                    return (
                        <div key={stage.id} className={`pipeline-stage-card ${status}`} id={`stage-${stage.id}`}>
                            <div className="stage-card-header">
                                <span className="stage-card-title-text">
                                    <span className="stage-num-chip">{stage.num}</span>
                                    <span className="stage-icon-wrap">{stage.icon}</span>
                                    <span>{stage.title}</span>
                                </span>
                                <span className={`stage-card-badge ${status}`}>
                                    {status === 'active' && <span className="stage-pulse-dot" />}
                                    {status === 'done' && <CheckCircle2 size={10} />}
                                    {status === 'error' && <AlertCircle size={10} />}
                                    <span>{data.badge || 'IDLE'}</span>
                                </span>
                            </div>
                            <div className="stage-card-detail" title={data.detail}>
                                {data.detail || '-'}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default PipelineVisualizer;
