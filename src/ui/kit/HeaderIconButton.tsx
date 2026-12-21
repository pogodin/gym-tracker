// Icon-only header button (Profile, view toggle). Honours the block's color and shape props.
import type { CommonProps } from '../layout/blocks';
import { iconShape, textColor } from './blockStyle';
import { Icon } from './Icon';
import { tid } from './tid';

export function HeaderIconButton({ id, label, icon, onClick, props = {} }: {
  id: string; label: string; icon: string; onClick: () => void; props?: CommonProps;
}) {
  const color = props.color ? textColor(props.color) : 'text-gray-600 dark:text-gray-300';
  return (
    <button {...tid(id)} aria-label={label} onClick={onClick} className={`${iconShape(props)} p-2 ${color} active:bg-gray-100 dark:active:bg-gray-800`}>
      <Icon name={icon} className="h-6 w-6" />
    </button>
  );
}
