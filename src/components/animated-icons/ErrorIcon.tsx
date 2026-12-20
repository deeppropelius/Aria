import { AnimatedIcon } from './AnimatedIcon';
import type { AnimatedIconProps } from './types';

export interface ErrorIconProps extends AnimatedIconProps {}

export function ErrorIcon(props: ErrorIconProps) {
    return (
        <AnimatedIcon
            {...props}
            iconName="error"
            markup={"<path class=\"er-t\" d=\"M12 3.5 21.5 20h-19z\"/><path class=\"er-t ac\" d=\"M12 10v4\"/><circle class=\"er-d fa\" cx=\"12\" cy=\"17\" r=\".9\"/>"}
        />
    );
}
