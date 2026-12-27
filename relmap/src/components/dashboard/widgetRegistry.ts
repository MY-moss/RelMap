import {
  StatsOverviewWidget,
  RecentActivityWidget,
  IntimacyDistributionWidget,
  LifecycleDistributionWidget,
  MonthlyTrendWidget,
  LostContactWidget,
  ReminderWidget,
  MainIdentityWidget,
} from './dashboardWidgets'

export const WIDGET_REGISTRY: Record<string, { title: string; component: (props: { onRemove?: () => void }) => JSX.Element | null }> = {
  'stats-overview': { title: '数据概览', component: StatsOverviewWidget },
  'recent-activity': { title: '最近活动', component: RecentActivityWidget },
  'intimacy-distribution': { title: '亲密度分布', component: IntimacyDistributionWidget },
  'lifecycle-distribution': { title: '生命周期分布', component: LifecycleDistributionWidget },
  'monthly-trend': { title: '月度交互趋势', component: MonthlyTrendWidget },
  'lost-contact': { title: '断联提醒', component: LostContactWidget },
  'reminders': { title: '待办提醒', component: ReminderWidget },
  'main-identity': { title: '主身份概览', component: MainIdentityWidget },
}
