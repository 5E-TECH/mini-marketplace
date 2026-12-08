import { useNavigation } from 'react-router';

/** Bo'lim sahifasi yuklanayotganda (lazy) tepada ingichka chiziq */
export function NavigationProgress() {
  const navigation = useNavigation();
  if (navigation.state === 'idle') return null;
  return (
    <div className="adm-progress" role="progressbar" aria-label="Sahifa yuklanmoqda">
      <span className="adm-progress__bar" />
    </div>
  );
}
