import { AnimatedIcon } from './AnimatedIcon';
import type { AnimatedIconProps } from './types';

export interface DoneIconProps extends AnimatedIconProps {}

export function DoneIcon(props: DoneIconProps) {
    return (
        <AnimatedIcon
            {...props}
            iconName="done"
            markup={"<circle class=\"x14-c fa\" cx=\"12\" cy=\"12\" r=\"9\"/><path class=\"x14-k dr\" pathLength=\"1\" style=\"stroke:#fff\" d=\"m8 12.3 2.8 2.8 5.2-5.6\"/><circle class=\"x14-w ac\" style=\"stroke-width:1\" cx=\"12\" cy=\"12\" r=\"9\"/>"}
        />
    );
}
