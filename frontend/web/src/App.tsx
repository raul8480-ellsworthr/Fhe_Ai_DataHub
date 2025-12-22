import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface DataSet {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  category: string;
}

interface ContributionStat {
  address: string;
  dataSets: number;
  totalValue: number;
  verifiedCount: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [dataSets, setDataSets] = useState<DataSet[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingDataSet, setCreatingDataSet] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newDataSet, setNewDataSet] = useState({ 
    name: "", 
    value: "", 
    description: "",
    category: "AI Training"
  });
  const [selectedDataset, setSelectedDataset] = useState<DataSet | null>(null);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [contributionStats, setContributionStats] = useState<ContributionStat[]>([]);
  const [showStats, setShowStats] = useState(false);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadDataSets();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadDataSets = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setDataSets([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const dataSetsList: DataSet[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          dataSetsList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            category: "AI Training"
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setDataSets(dataSetsList);
      calculateContributions(dataSetsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setDataSets([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateContributions = (datasets: DataSet[]) => {
    const statsMap = new Map<string, ContributionStat>();
    
    datasets.forEach(dataset => {
      const existing = statsMap.get(dataset.creator) || { 
        address: dataset.creator, 
        dataSets: 0, 
        totalValue: 0, 
        verifiedCount: 0 
      };
      
      existing.dataSets += 1;
      existing.totalValue += dataset.publicValue1;
      if (dataset.isVerified) existing.verifiedCount += 1;
      
      statsMap.set(dataset.creator, existing);
    });
    
    const statsArray = Array.from(statsMap.values())
      .sort((a, b) => b.dataSets - a.dataSets)
      .slice(0, 10);
    
    setContributionStats(statsArray);
  };

  const handleCheckAvailability = async () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      setTransactionStatus({ visible: true, status: "pending", message: "Checking availability..." });
      const available = await contract.isAvailable();
      
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e: any) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const handleCreateDataSet = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingDataSet(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Encrypting data with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const dataValue = parseInt(newDataSet.value) || 0;
      const businessId = `dataset-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, dataValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newDataSet.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        0,
        newDataSet.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Dataset created with FHE encryption!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadDataSets();
      setShowCreateModal(false);
      setNewDataSet({ name: "", value: "", description: "", category: "AI Training" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingDataSet(false); 
    }
  };

  const handleDecryptDataset = async (dataset: DataSet) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return;
      
      if (dataset.isVerified) {
        setDecryptedValue(dataset.decryptedValue);
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(dataset.id);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(dataset.id, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadDataSets();
      setDecryptedValue(Number(clearValue));
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        await loadDataSets();
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const renderStats = () => {
    const totalDataSets = dataSets.length;
    const verifiedDataSets = dataSets.filter(d => d.isVerified).length;
    const totalValue = dataSets.reduce((sum, d) => sum + d.publicValue1, 0);
    
    return (
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">📊</div>
          <div className="stat-content">
            <div className="stat-value">{totalDataSets}</div>
            <div className="stat-label">Total Datasets</div>
          </div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">✅</div>
          <div className="stat-content">
            <div className="stat-value">{verifiedDataSets}</div>
            <div className="stat-label">Verified</div>
          </div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">🔐</div>
          <div className="stat-content">
            <div className="stat-value">{totalValue}</div>
            <div className="stat-label">FHE Value</div>
          </div>
        </div>
      </div>
    );
  };

  const renderChart = () => {
    const categories = ["AI Training", "Model Params", "Contributions", "Revenue"];
    const values = [65, 40, 80, 30];
    
    return (
      <div className="chart-container">
        <div className="chart-header">
          <h3>Data Distribution</h3>
          <span className="chart-badge">FHE Encrypted</span>
        </div>
        <div className="chart-bars">
          {categories.map((category, index) => (
            <div className="chart-bar" key={index}>
              <div className="bar-label">
                <span className="category-name">{category}</span>
                <span className="category-value">{values[index]}%</span>
              </div>
              <div className="bar-track">
                <div 
                  className="bar-fill" 
                  style={{ 
                    width: `${values[index]}%`,
                    background: `linear-gradient(90deg, var(--metal-gold) 0%, var(--metal-copper) 100%)`
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderContributions = () => {
    return (
      <div className="contributions-panel">
        <div className="panel-header">
          <h3>Top Contributors</h3>
          <button 
            className="close-contributions" 
            onClick={() => setShowStats(false)}
          >
            ×
          </button>
        </div>
        <div className="contributions-list">
          {contributionStats.map((stat, index) => (
            <div className="contributor-row" key={index}>
              <div className="contributor-rank">#{index + 1}</div>
              <div className="contributor-address">
                {`${stat.address.substring(0, 6)}...${stat.address.substring(38)}`}
              </div>
              <div className="contributor-stats">
                <span className="stat-badge">{stat.dataSets} sets</span>
                <span className="stat-badge verified">{stat.verifiedCount} verified</span>
              </div>
              <div className="contributor-value">
                {stat.totalValue} pts
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading FHE DataHub...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">🔐</div>
          <h1>FHE AI DataHub</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailability}
            className="check-btn"
            title="Check contract availability"
          >
            Check Contract
          </button>
          
          <button 
            onClick={() => setShowCreateModal(true)}
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + Upload Dataset
          </button>
          
          <button 
            onClick={() => setShowStats(!showStats)}
            className="stats-btn"
          >
            📈 Stats
          </button>
          
          <div className="wallet-connect">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="dashboard-container">
        <div className="dashboard-sidebar">
          <div className="sidebar-section">
            <h3>FHE Process</h3>
            <div className="process-step">
              <div className="step-number">1</div>
              <div className="step-content">
                <strong>Encrypt Data</strong>
                <p>Encrypt integer data with FHE</p>
              </div>
            </div>
            <div className="process-step">
              <div className="step-number">2</div>
              <div className="step-content">
                <strong>Store on-chain</strong>
                <p>Store encrypted data on blockchain</p>
              </div>
            </div>
            <div className="process-step">
              <div className="step-number">3</div>
              <div className="step-content">
                <strong>Train Models</strong>
                <p>Train AI models on encrypted data</p>
              </div>
            </div>
            <div className="process-step">
              <div className="step-number">4</div>
              <div className="step-content">
                <strong>Verify & Decrypt</strong>
                <p>Decrypt and verify on-chain</p>
              </div>
            </div>
          </div>
          
          {renderChart()}
        </div>
        
        <div className="dashboard-main">
          {renderStats()}
          
          <div className="datasets-header">
            <h2>Encrypted Datasets</h2>
            <button 
              onClick={loadDataSets} 
              className="refresh-btn" 
              disabled={isRefreshing}
            >
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
          
          <div className="datasets-grid">
            {dataSets.length === 0 ? (
              <div className="no-datasets">
                <div className="empty-icon">🔐</div>
                <p>No encrypted datasets found</p>
                <button 
                  className={`upload-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={() => setShowCreateModal(true)}
                >
                  Upload First Dataset
                </button>
              </div>
            ) : dataSets.map((dataset, index) => (
              <div 
                className={`dataset-card ${selectedDataset?.id === dataset.id ? "selected" : ""} ${dataset.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedDataset(dataset)}
              >
                <div className="card-header">
                  <div className="dataset-name">{dataset.name}</div>
                  <div className={`dataset-status ${dataset.isVerified ? "verified" : "encrypted"}`}>
                    {dataset.isVerified ? "✅ Verified" : "🔐 Encrypted"}
                  </div>
                </div>
                
                <div className="card-content">
                  <div className="dataset-description">{dataset.description}</div>
                  
                  <div className="dataset-meta">
                    <div className="meta-item">
                      <span>Public Value:</span>
                      <strong>{dataset.publicValue1}</strong>
                    </div>
                    <div className="meta-item">
                      <span>Creator:</span>
                      <strong>{dataset.creator.substring(0, 6)}...{dataset.creator.substring(38)}</strong>
                    </div>
                    <div className="meta-item">
                      <span>Date:</span>
                      <strong>{new Date(dataset.timestamp * 1000).toLocaleDateString()}</strong>
                    </div>
                  </div>
                  
                  {dataset.isVerified && dataset.decryptedValue !== 0 && (
                    <div className="dataset-decrypted">
                      <div className="decrypted-label">Decrypted Value:</div>
                      <div className="decrypted-value">{dataset.decryptedValue}</div>
                    </div>
                  )}
                </div>
                
                <div className="card-actions">
                  <button 
                    className={`decrypt-btn ${dataset.isVerified ? 'decrypted' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDecryptDataset(dataset);
                    }}
                    disabled={isDecrypting || fheIsDecrypting}
                  >
                    {isDecrypting ? "Decrypting..." : dataset.isVerified ? "✅ Verified" : "🔓 Decrypt"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>Upload Encrypted Dataset</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <div className="notice-icon">🔐</div>
                <div className="notice-content">
                  <strong>FHE Encryption</strong>
                  <p>Dataset value will be encrypted with FHE (Integer only)</p>
                </div>
              </div>
              
              <div className="form-group">
                <label>Dataset Name *</label>
                <input 
                  type="text" 
                  value={newDataSet.name} 
                  onChange={(e) => setNewDataSet({...newDataSet, name: e.target.value})} 
                  placeholder="Enter dataset name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Data Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newDataSet.value} 
                  onChange={(e) => setNewDataSet({...newDataSet, value: e.target.value})} 
                  placeholder="Enter integer value..." 
                  min="0"
                />
                <div className="data-type">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-group">
                <label>Description *</label>
                <textarea 
                  value={newDataSet.description} 
                  onChange={(e) => setNewDataSet({...newDataSet, description: e.target.value})} 
                  placeholder="Enter dataset description..." 
                  rows={3}
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={handleCreateDataSet} 
                disabled={creatingDataSet || isEncrypting || !newDataSet.name || !newDataSet.value || !newDataSet.description} 
                className="submit-btn"
              >
                {creatingDataSet || isEncrypting ? "Encrypting..." : "Upload Encrypted"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedDataset && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Dataset Details</h2>
              <button onClick={() => {
                setSelectedDataset(null);
                setDecryptedValue(null);
              }} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="detail-info">
                <div className="info-row">
                  <span>Dataset Name:</span>
                  <strong>{selectedDataset.name}</strong>
                </div>
                <div className="info-row">
                  <span>Creator:</span>
                  <strong>{selectedDataset.creator.substring(0, 6)}...{selectedDataset.creator.substring(38)}</strong>
                </div>
                <div className="info-row">
                  <span>Created:</span>
                  <strong>{new Date(selectedDataset.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="info-row">
                  <span>Public Value:</span>
                  <strong>{selectedDataset.publicValue1}</strong>
                </div>
                <div className="info-row">
                  <span>Status:</span>
                  <strong className={selectedDataset.isVerified ? "verified" : "encrypted"}>
                    {selectedDataset.isVerified ? "On-chain Verified" : "FHE Encrypted"}
                  </strong>
                </div>
              </div>
              
              <div className="description-box">
                <h4>Description</h4>
                <p>{selectedDataset.description}</p>
              </div>
              
              <div className="fhe-section">
                <h4>FHE Data</h4>
                <div className="fhe-data">
                  <div className="data-label">Encrypted Value:</div>
                  <div className="data-value encrypted">🔐 FHE Integer</div>
                  
                  {selectedDataset.isVerified || decryptedValue !== null ? (
                    <div className="decrypted-display">
                      <div className="data-label">Decrypted Value:</div>
                      <div className="data-value decrypted">
                        {selectedDataset.isVerified ? selectedDataset.decryptedValue : decryptedValue}
                        <span className="data-badge">
                          {selectedDataset.isVerified ? "On-chain" : "Local"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <button 
                      className="decrypt-btn"
                      onClick={() => handleDecryptDataset(selectedDataset)}
                      disabled={isDecrypting || fheIsDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : "Decrypt with FHE"}
                    </button>
                  )}
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button 
                onClick={() => {
                  setSelectedDataset(null);
                  setDecryptedValue(null);
                }} 
                className="close-btn"
              >
                Close
              </button>
              {!selectedDataset.isVerified && (
                <button 
                  onClick={() => handleDecryptDataset(selectedDataset)}
                  disabled={isDecrypting || fheIsDecrypting}
                  className="verify-btn"
                >
                  Verify On-chain
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      
      {showStats && renderContributions()}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;