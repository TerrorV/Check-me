import './App.css';
import { MainComponent, type MainProps } from './Main.component';

function App({ service }: MainProps) {
  return (
    <div className="App">
      <header className="App-header">
        <MainComponent service={service} />
      </header>
    </div>
  );
}

export default App;
