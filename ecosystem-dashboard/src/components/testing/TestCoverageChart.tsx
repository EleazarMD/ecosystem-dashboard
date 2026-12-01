export interface ChartData {
  labels: string[];
  datasets: {
    label: string;
    data: number[];
    backgroundColor: string;
  }[];
}

export interface TestCoverageChartProps {
  data: ChartData;
  title?: string;
}

export default function TestCoverageChart(_props: TestCoverageChartProps) { return null; }
