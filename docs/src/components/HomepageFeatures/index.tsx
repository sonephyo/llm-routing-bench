import type {ReactNode} from 'react';
import Link from '@docusaurus/Link';
import clsx from 'clsx';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

type FeatureItem = {
  title: string;
  description: ReactNode;
};

const FeatureList: FeatureItem[] = [
  {
    title: 'Run locally',
    description: (
      <>
        Follow a request through the Go router and two fake backends.
        {' '}<Link to="/docs/getting-started/dev-mode">Try the GPU-free demo</Link>
      </>
    ),
  },
  {
    title: 'Run the experiment',
    description: (
      <>
        Configure two vLLM replicas, generate traffic with Vegeta and verify the results.
        {' '}<Link to="/docs/getting-started/production-mode">Set up the GPU benchmark</Link>
      </>
    ),
  },
  {
    title: 'Explore the findings',
    description: (
      <>
        Compare Round Robin, Random, Least Queue and Least KV Cache across workloads.
        {' '}<Link to="/docs/research/results">Read the results</Link>
      </>
    ),
  },
];

function Feature({title, description}: FeatureItem) {
  return (
    <div className={clsx('col col--4')}>
      <div className="text--center padding-horiz--md" style={{paddingTop: '1.5rem'}}>
        <Heading as="h3">{title}</Heading>
        <p>{description}</p>
      </div>
    </div>
  );
}

export default function HomepageFeatures(): ReactNode {
  return (
    <section className={styles.features}>
      <div className="container">
        <div className="row">
          {FeatureList.map((props, idx) => (
            <Feature key={idx} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}
